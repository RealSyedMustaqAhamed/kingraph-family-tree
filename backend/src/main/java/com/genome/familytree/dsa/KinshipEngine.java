package com.genome.familytree.dsa;

import com.genome.familytree.domain.Gender;
import com.genome.familytree.domain.Person;
import com.genome.familytree.dsa.KinshipResult.PathStep;
import com.genome.familytree.dsa.KinshipResult.StepDirection;

import java.util.*;

/**
 * Core Graph & DAG Kinship Inference Engine.
 * <p>
 * Combines:
 * 1. Upward Ancestor DAG BFS + Lowest Common Ancestor (LCA) Matrix for blood kinship (1st..Nth cousins, removed degrees)
 * 2. General Wright's Coefficient of Relationship (R) & Inbreeding Coefficient (F) across consanguineous DAGs
 * 3. Patrilineal / Matrilineal (mtDNA) lineage classification & civil consanguinity degree (u + v)
 * 4. Bidirectional BFS across the typed multigraph (PARENT, CHILD, SPOUSE, SIBLING)
 * 5. Symbolic Path Grammar Reducer for in-laws, step-relatives, and arbitrarily far compound affinity chains
 */
public final class KinshipEngine {

    private static final int MAX_WRIGHT_DEPTH = 10;
    private static final int MAX_PATH_ENUM = 1800;

    private KinshipEngine() {}

    private record AncestorEntry(int distance, UUID childUsed) {}
    private record WrightMetrics(double relatednessPct, double offspringInbreedingPct) {}

    public static List<KinshipResult> discoverAllRelatives(FamilyGraph graph, UUID personId) {
        if (graph.getPerson(personId) == null) {
            return List.of();
        }
        Map<UUID, Double> inbreedingMemo = new HashMap<>();
        List<KinshipResult> results = new ArrayList<>();
        for (Person other : graph.getAllPersons()) {
            if (other.getId().equals(personId)) continue;
            KinshipResult res = analyzeInternal(graph, personId, other.getId(), inbreedingMemo);
            if (res.category() != KinshipCategory.UNRELATED) {
                results.add(res);
            }
        }
        results.sort(Comparator
                .comparingInt(KinshipResult::hopDistance)
                .thenComparing(r -> r.category().ordinal())
                .thenComparing(KinshipResult::relationshipTitle)
                .thenComparing(KinshipResult::toName));
        return results;
    }

    public static KinshipResult analyze(FamilyGraph graph, UUID fromId, UUID toId) {
        return analyzeInternal(graph, fromId, toId, new HashMap<>());
    }

    private static KinshipResult analyzeInternal(
            FamilyGraph graph, UUID fromId, UUID toId, Map<UUID, Double> inbreedingMemo
    ) {
        Person from = graph.getPerson(fromId);
        Person to = graph.getPerson(toId);
        if (from == null || to == null) {
            throw new IllegalArgumentException("Both people must exist in the family graph.");
        }

        if (fromId.equals(toId)) {
            double selfF = computeIndividualInbreeding(graph, fromId, inbreedingMemo, new HashSet<>());
            return new KinshipResult(
                    fromId, from.getFullName(),
                    toId, to.getFullName(),
                    "Self",
                    KinshipCategory.SELF,
                    0, 0, null, null, 0,
                    100.0, roundPct(selfF * 100.0), "Self",
                    List.of(), List.of(),
                    List.of(), List.of(fromId),
                    from.getFullName() + " is the selected person."
            );
        }

        Map<UUID, AncestorEntry> ancFrom = collectAncestors(graph, fromId);
        Map<UUID, AncestorEntry> ancTo = collectAncestors(graph, toId);

        Set<UUID> commonAncestors = new LinkedHashSet<>(ancFrom.keySet());
        commonAncestors.retainAll(ancTo.keySet());

        // Direct spouse check (1 hop) takes precedence as primary social title,
        // while still reporting underlying consanguinity if spouses share common ancestors.
        if (graph.getSpouses(fromId).contains(toId)) {
            String title = spouseTitle(to.getGender());
            PathStep step = new PathStep(fromId, from.getFullName(), toId, to.getFullName(), StepDirection.SPOUSE);
            WrightMetrics wright = commonAncestors.isEmpty()
                    ? new WrightMetrics(0.0, 0.0)
                    : computeWrightMetrics(graph, fromId, toId, commonAncestors, inbreedingMemo);

            String note = to.getFullName() + " is " + from.getFullName() + "'s " + title.toLowerCase() + ".";
            if (!commonAncestors.isEmpty() && wright.relatednessPct() > 0) {
                KinshipResult bloodSub = buildConsanguineousResult(graph, from, to, ancFrom, ancTo, commonAncestors, inbreedingMemo);
                note += String.format(Locale.US,
                        " Note: Also blood-related as %s (%.2f%% shared DNA, offspring inbreeding F = %.2f%%).",
                        bloodSub.relationshipTitle(), wright.relatednessPct(), wright.offspringInbreedingPct());
            }
            return new KinshipResult(
                    fromId, from.getFullName(),
                    toId, to.getFullName(),
                    title,
                    KinshipCategory.IMMEDIATE,
                    1, 0, null, null, null,
                    wright.relatednessPct(), wright.offspringInbreedingPct(),
                    commonAncestors.isEmpty() ? "Affinity" : "Consanguineous Spouse",
                    List.of(), List.of(),
                    List.of(step), List.of(fromId, toId),
                    note
            );
        }

        // 1. Consanguineous (Blood) Inference via Ancestor DAG BFS + LCA
        if (!commonAncestors.isEmpty()) {
            return buildConsanguineousResult(graph, from, to, ancFrom, ancTo, commonAncestors, inbreedingMemo);
        }

        // 2. General Multigraph Shortest Path via Bidirectional BFS
        List<PathStep> path = findShortestBidirectionalPath(graph, fromId, toId);
        if (path == null || path.isEmpty()) {
            return new KinshipResult(
                    fromId, from.getFullName(),
                    toId, to.getFullName(),
                    "Unrelated",
                    KinshipCategory.UNRELATED,
                    -1, 0, null, null, null, 0.0, 0.0, "None",
                    List.of(), List.of(),
                    List.of(), List.of(),
                    "No family connection path exists between " + from.getFullName() + " and " + to.getFullName() + " yet."
            );
        }

        return reducePathToKinship(graph, from, to, path);
    }

    // -------------------------------------------------------------------------
    // 1. Consanguineous LCA + General Wright's Coefficient (R & F) Engine
    // -------------------------------------------------------------------------

    private static Map<UUID, AncestorEntry> collectAncestors(FamilyGraph graph, UUID startId) {
        Map<UUID, AncestorEntry> map = new LinkedHashMap<>();
        Deque<UUID> queue = new ArrayDeque<>();
        map.put(startId, new AncestorEntry(0, null));
        queue.add(startId);

        while (!queue.isEmpty()) {
            UUID curr = queue.poll();
            int dist = map.get(curr).distance();
            for (UUID parent : graph.getParents(curr)) {
                if (!map.containsKey(parent)) {
                    map.put(parent, new AncestorEntry(dist + 1, curr));
                    queue.add(parent);
                }
            }
        }
        return map;
    }

    private static KinshipResult buildConsanguineousResult(
            FamilyGraph graph,
            Person from,
            Person to,
            Map<UUID, AncestorEntry> ancFrom,
            Map<UUID, AncestorEntry> ancTo,
            Set<UUID> commonAncestors,
            Map<UUID, Double> inbreedingMemo
    ) {
        int bestSum = Integer.MAX_VALUE;
        int bestMin = Integer.MAX_VALUE;
        int bestU = 0;
        int bestV = 0;
        List<UUID> bestLcas = new ArrayList<>();

        for (UUID ancId : commonAncestors) {
            int u = ancFrom.get(ancId).distance();
            int v = ancTo.get(ancId).distance();
            int sum = u + v;
            int min = Math.min(u, v);

            if (sum < bestSum || (sum == bestSum && min < bestMin)) {
                bestSum = sum;
                bestMin = min;
                bestU = u;
                bestV = v;
                bestLcas.clear();
                bestLcas.add(ancId);
            } else if (sum == bestSum && min == bestMin && u == bestU && v == bestV) {
                bestLcas.add(ancId);
            }
        }

        UUID primaryLca = bestLcas.get(0);
        boolean isHalfBlood = determineHalfBlood(graph, from.getId(), to.getId(), bestU, bestV, bestLcas.size());

        BloodClassification cls = classifyBlood(bestU, bestV, to.getGender(), isHalfBlood);
        List<PathStep> path = buildLcaPath(graph, from.getId(), to.getId(), primaryLca, ancFrom, ancTo);
        List<UUID> pathNodeIds = extractNodeIds(from.getId(), path);

        WrightMetrics wright = computeWrightMetrics(graph, from.getId(), to.getId(), commonAncestors, inbreedingMemo);
        String lineage = detectLineageSide(graph, path, bestU, bestV);
        int consanguinityDegree = bestU + bestV;

        List<String> lcaNames = bestLcas.stream()
                .map(id -> graph.getPerson(id).getFullName())
                .toList();

        String explanation = buildBloodExplanation(
                from.getFullName(), to.getFullName(),
                bestU, bestV, cls.title(), lcaNames, wright.relatednessPct(), lineage
        );

        return new KinshipResult(
                from.getId(), from.getFullName(),
                to.getId(), to.getFullName(),
                cls.title(),
                cls.category(),
                path.size(),
                bestV - bestU,
                cls.cousinDegree(),
                cls.timesRemoved(),
                consanguinityDegree,
                wright.relatednessPct(),
                wright.offspringInbreedingPct(),
                lineage,
                bestLcas,
                lcaNames,
                path,
                pathNodeIds,
                explanation
        );
    }

    private static String detectLineageSide(FamilyGraph graph, List<PathStep> path, int u, int v) {
        if (path.isEmpty()) return "Bilateral";
        if (u > 0 && v == 0) {
            // Ancestor chain: check genders of parents climbed
            return classifySingleChainLineage(graph, path, true);
        }
        if (u == 0 && v > 0) {
            // Descendant chain: check genders of parents stepped down from
            return classifySingleChainLineage(graph, path, false);
        }
        // Collateral tie (siblings, aunts/uncles, cousins): inspect upward steps from 'from'
        List<PathStep> upSteps = path.stream().filter(s -> s.direction() == StepDirection.PARENT).toList();
        if (upSteps.isEmpty()) return "Bilateral";
        if (u == 1 && v == 1) return "Shared Parentage";

        boolean allMale = true;
        boolean allFemale = true;
        for (PathStep s : upSteps) {
            Gender g = graph.getPerson(s.toId()).getGender();
            if (g != Gender.MALE) allMale = false;
            if (g != Gender.FEMALE) allFemale = false;
        }
        if (allMale) return "Paternal Line";
        if (allFemale) return "Maternal Line (mtDNA)";
        Gender firstParentGender = graph.getPerson(upSteps.get(0).toId()).getGender();
        if (firstParentGender == Gender.MALE) return "Paternal Side";
        if (firstParentGender == Gender.FEMALE) return "Maternal Side";
        return "Bilateral";
    }

    private static String classifySingleChainLineage(FamilyGraph graph, List<PathStep> path, boolean upward) {
        boolean allMale = true;
        boolean allFemale = true;
        for (PathStep s : path) {
            UUID relevant = upward ? s.toId() : s.fromId();
            Gender g = graph.getPerson(relevant).getGender();
            if (g != Gender.MALE) allMale = false;
            if (g != Gender.FEMALE) allFemale = false;
        }
        if (allMale) return "Direct Paternal Line";
        if (allFemale) return "Direct Maternal Line (mtDNA)";
        UUID firstSideId = upward ? path.get(0).toId() : path.get(0).fromId();
        Gender firstG = graph.getPerson(firstSideId).getGender();
        if (firstG == Gender.MALE) return "Paternal Side";
        if (firstG == Gender.FEMALE) return "Maternal Side";
        return "Bilateral";
    }

    private static boolean determineHalfBlood(
            FamilyGraph graph, UUID fromId, UUID toId, int u, int v, int lcaCountAtMin
    ) {
        if (u == 0 || v == 0) return false;
        if (lcaCountAtMin >= 2) return false;
        if (u == 1 && v == 1) {
            return graph.getParents(fromId).size() >= 2 || graph.getParents(toId).size() >= 2;
        }
        return false;
    }

    private static List<PathStep> buildLcaPath(
            FamilyGraph graph,
            UUID fromId,
            UUID toId,
            UUID lcaId,
            Map<UUID, AncestorEntry> ancFrom,
            Map<UUID, AncestorEntry> ancTo
    ) {
        List<PathStep> steps = new ArrayList<>();

        List<UUID> upNodes = new ArrayList<>();
        UUID cursor = lcaId;
        while (cursor != null) {
            upNodes.add(cursor);
            cursor = ancFrom.get(cursor).childUsed();
        }
        Collections.reverse(upNodes);
        for (int i = 0; i < upNodes.size() - 1; i++) {
            UUID a = upNodes.get(i);
            UUID b = upNodes.get(i + 1);
            steps.add(new PathStep(a, graph.getPerson(a).getFullName(), b, graph.getPerson(b).getFullName(), StepDirection.PARENT));
        }

        cursor = lcaId;
        while (ancTo.get(cursor).childUsed() != null) {
            UUID nextChild = ancTo.get(cursor).childUsed();
            steps.add(new PathStep(cursor, graph.getPerson(cursor).getFullName(),
                    nextChild, graph.getPerson(nextChild).getFullName(), StepDirection.CHILD));
            cursor = nextChild;
        }
        return steps;
    }

    /**
     * Exact Wright's Relatedness (R) and Offspring Inbreeding Coefficient (F):
     *   phi(A, B) = sum_{c, disjoint P_A, P_B} (0.5)^(len(P_A) + len(P_B) + 1) * (1 + F_c)
     *   R(A, B)   = 2 * phi(A, B) / sqrt((1 + F_A) * (1 + F_B))
     */
    private static WrightMetrics computeWrightMetrics(
            FamilyGraph graph,
            UUID fromId,
            UUID toId,
            Set<UUID> commonAncestors,
            Map<UUID, Double> inbreedingMemo
    ) {
        double phi = computeKinshipCoefficient(graph, fromId, toId, commonAncestors, inbreedingMemo, new HashSet<>());
        double fa = computeIndividualInbreeding(graph, fromId, inbreedingMemo, new HashSet<>());
        double fb = computeIndividualInbreeding(graph, toId, inbreedingMemo, new HashSet<>());
        double r = (2.0 * phi) / Math.sqrt((1.0 + fa) * (1.0 + fb));
        return new WrightMetrics(roundPct(Math.min(100.0, r * 100.0)), roundPct(Math.min(100.0, phi * 100.0)));
    }

    private static double computeIndividualInbreeding(
            FamilyGraph graph,
            UUID personId,
            Map<UUID, Double> memo,
            Set<UUID> activeStack
    ) {
        if (memo.containsKey(personId)) return memo.get(personId);
        if (!activeStack.add(personId)) return 0.0;

        List<UUID> parents = new ArrayList<>(graph.getParents(personId));
        double f = 0.0;
        if (parents.size() >= 2) {
            UUID p1 = parents.get(0);
            UUID p2 = parents.get(1);
            Map<UUID, AncestorEntry> a1 = collectAncestors(graph, p1);
            Map<UUID, AncestorEntry> a2 = collectAncestors(graph, p2);
            Set<UUID> common = new LinkedHashSet<>(a1.keySet());
            common.retainAll(a2.keySet());
            if (!common.isEmpty()) {
                f = computeKinshipCoefficient(graph, p1, p2, common, memo, activeStack);
            }
        }
        activeStack.remove(personId);
        memo.put(personId, f);
        return f;
    }

    private static double computeKinshipCoefficient(
            FamilyGraph graph,
            UUID aId,
            UUID bId,
            Set<UUID> commonAncestors,
            Map<UUID, Double> inbreedingMemo,
            Set<UUID> activeStack
    ) {
        Map<UUID, List<List<UUID>>> pathsFrom = enumerateAncestorPaths(graph, aId);
        Map<UUID, List<List<UUID>>> pathsTo = enumerateAncestorPaths(graph, bId);

        double phi = 0.0;
        for (UUID anc : commonAncestors) {
            List<List<UUID>> listA = pathsFrom.getOrDefault(anc, List.of());
            List<List<UUID>> listB = pathsTo.getOrDefault(anc, List.of());
            double fc = computeIndividualInbreeding(graph, anc, inbreedingMemo, activeStack);
            for (List<UUID> pa : listA) {
                Set<UUID> setA = new HashSet<>(pa);
                for (List<UUID> pb : listB) {
                    if (shareOnlyEndpoint(setA, pb, anc)) {
                        int lenA = pa.size() - 1;
                        int lenB = pb.size() - 1;
                        phi += Math.pow(0.5, lenA + lenB + 1) * (1.0 + fc);
                    }
                }
            }
        }
        return phi;
    }

    private static double roundPct(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }

    private static boolean shareOnlyEndpoint(Set<UUID> setA, List<UUID> pb, UUID endpoint) {
        for (UUID node : pb) {
            if (!node.equals(endpoint) && setA.contains(node)) {
                return false;
            }
        }
        return true;
    }

    private static Map<UUID, List<List<UUID>>> enumerateAncestorPaths(FamilyGraph graph, UUID startId) {
        Map<UUID, List<List<UUID>>> result = new HashMap<>();
        List<UUID> current = new ArrayList<>();
        current.add(startId);
        int[] counter = {0};
        dfsAncestorPaths(graph, startId, current, result, counter);
        return result;
    }

    private static void dfsAncestorPaths(
            FamilyGraph graph,
            UUID curr,
            List<UUID> path,
            Map<UUID, List<List<UUID>>> result,
            int[] counter
    ) {
        if (counter[0] >= MAX_PATH_ENUM) return;
        counter[0]++;
        result.computeIfAbsent(curr, k -> new ArrayList<>()).add(new ArrayList<>(path));
        if (path.size() - 1 >= MAX_WRIGHT_DEPTH) return;

        for (UUID parent : graph.getParents(curr)) {
            if (!path.contains(parent)) {
                path.add(parent);
                dfsAncestorPaths(graph, parent, path, result, counter);
                path.remove(path.size() - 1);
            }
        }
    }

    // -------------------------------------------------------------------------
    // 2. Bidirectional BFS over Typed Multigraph
    // -------------------------------------------------------------------------

    private record BfsNode(UUID prevId, StepDirection direction) {}

    private static List<PathStep> findShortestBidirectionalPath(FamilyGraph graph, UUID startId, UUID targetId) {
        Map<UUID, BfsNode> forwardVisited = new HashMap<>();
        Map<UUID, BfsNode> backwardVisited = new HashMap<>();

        Deque<UUID> forwardQueue = new ArrayDeque<>();
        Deque<UUID> backwardQueue = new ArrayDeque<>();

        forwardVisited.put(startId, new BfsNode(null, null));
        backwardVisited.put(targetId, new BfsNode(null, null));
        forwardQueue.add(startId);
        backwardQueue.add(targetId);

        UUID meetingNode = null;

        while (!forwardQueue.isEmpty() && !backwardQueue.isEmpty()) {
            if (forwardQueue.size() <= backwardQueue.size()) {
                meetingNode = expandFrontier(graph, forwardQueue, forwardVisited, backwardVisited, true);
            } else {
                meetingNode = expandFrontier(graph, backwardQueue, backwardVisited, forwardVisited, false);
            }
            if (meetingNode != null) {
                break;
            }
        }

        if (meetingNode == null) {
            return null;
        }

        List<PathStep> steps = new ArrayList<>();
        UUID curr = meetingNode;
        while (!curr.equals(startId)) {
            BfsNode info = forwardVisited.get(curr);
            UUID prev = info.prevId();
            steps.add(new PathStep(prev, graph.getPerson(prev).getFullName(),
                    curr, graph.getPerson(curr).getFullName(), info.direction()));
            curr = prev;
        }
        Collections.reverse(steps);

        curr = meetingNode;
        while (!curr.equals(targetId)) {
            BfsNode info = backwardVisited.get(curr);
            UUID next = info.prevId();
            steps.add(new PathStep(curr, graph.getPerson(curr).getFullName(),
                    next, graph.getPerson(next).getFullName(), info.direction()));
            curr = next;
        }
        return steps;
    }

    private static UUID expandFrontier(
            FamilyGraph graph,
            Deque<UUID> queue,
            Map<UUID, BfsNode> ownVisited,
            Map<UUID, BfsNode> otherVisited,
            boolean isForward
    ) {
        int levelSize = queue.size();
        for (int i = 0; i < levelSize; i++) {
            UUID curr = queue.poll();
            for (NeighborEdge edge : neighborsOf(graph, curr)) {
                UUID next = edge.neighborId();
                if (ownVisited.containsKey(next)) continue;
                StepDirection storedDir = isForward ? edge.direction() : invertDirection(edge.direction());
                ownVisited.put(next, new BfsNode(curr, storedDir));
                if (otherVisited.containsKey(next)) {
                    return next;
                }
                queue.add(next);
            }
        }
        return null;
    }

    private record NeighborEdge(UUID neighborId, StepDirection direction) {}

    private static List<NeighborEdge> neighborsOf(FamilyGraph graph, UUID id) {
        List<NeighborEdge> list = new ArrayList<>();
        for (UUID p : graph.getParents(id)) {
            list.add(new NeighborEdge(p, StepDirection.PARENT));
        }
        for (UUID c : graph.getChildren(id)) {
            list.add(new NeighborEdge(c, StepDirection.CHILD));
        }
        for (UUID s : graph.getSpouses(id)) {
            list.add(new NeighborEdge(s, StepDirection.SPOUSE));
        }
        for (UUID sib : graph.getExplicitSiblings(id)) {
            list.add(new NeighborEdge(sib, StepDirection.SIBLING));
        }
        return list;
    }

    private static StepDirection invertDirection(StepDirection dir) {
        return switch (dir) {
            case PARENT -> StepDirection.CHILD;
            case CHILD -> StepDirection.PARENT;
            case SPOUSE -> StepDirection.SPOUSE;
            case SIBLING -> StepDirection.SIBLING;
        };
    }

    // -------------------------------------------------------------------------
    // 3. Symbolic Path Grammar Reducer (In-Laws, Step, Explicit Siblings & Far Affinity)
    // -------------------------------------------------------------------------

    private static KinshipResult reducePathToKinship(
            FamilyGraph graph, Person from, Person to, List<PathStep> path
    ) {
        int genDelta = computeGenerationDelta(path);
        List<UUID> nodeIds = extractNodeIds(from.getId(), path);
        List<StepDirection> dirs = path.stream().map(PathStep::direction).toList();

        boolean hasSpouse = dirs.contains(StepDirection.SPOUSE);

        if (!hasSpouse) {
            UVCoord uv = extractUVFromBloodSteps(dirs);
            if (uv != null) {
                BloodClassification cls = classifyBlood(uv.u(), uv.v(), to.getGender(), false);
                String explanation = buildStepExplanation(from.getFullName(), to.getFullName(), cls.title(), path);
                return new KinshipResult(
                        from.getId(), from.getFullName(),
                        to.getId(), to.getFullName(),
                        cls.title(),
                        cls.category(),
                        path.size(),
                        uv.v() - uv.u(),
                        cls.cousinDegree(),
                        cls.timesRemoved(),
                        uv.u() + uv.v(),
                        0.0, 0.0, "Explicit Sibling Branch",
                        List.of(), List.of(),
                        path, nodeIds,
                        explanation
                );
            }
        }

        List<StepDirection> normalized = normalizeParentChildToSibling(dirs);

        AffinityMatch canonical = matchCanonicalAffinity(normalized, to.getGender());
        if (canonical != null) {
            String explanation = buildStepExplanation(from.getFullName(), to.getFullName(), canonical.title(), path);
            return new KinshipResult(
                    from.getId(), from.getFullName(),
                    to.getId(), to.getFullName(),
                    canonical.title(),
                    canonical.category(),
                    path.size(),
                    genDelta,
                    null, null, null, 0.0, 0.0, "Affinity / Step",
                    List.of(), List.of(),
                    path, nodeIds,
                    explanation
            );
        }

        String compoundTitle = composeCompoundTitle(graph, path);
        String explanation = buildStepExplanation(from.getFullName(), to.getFullName(), compoundTitle, path);

        return new KinshipResult(
                from.getId(), from.getFullName(),
                to.getId(), to.getFullName(),
                compoundTitle,
                KinshipCategory.STEP_OR_AFFINITY,
                path.size(),
                genDelta,
                null, null, null, 0.0, 0.0, "Affinity / Step",
                List.of(), List.of(),
                path, nodeIds,
                explanation
        );
    }

    private record UVCoord(int u, int v) {}

    private static UVCoord extractUVFromBloodSteps(List<StepDirection> dirs) {
        int i = 0;
        int u = 0;
        while (i < dirs.size() && dirs.get(i) == StepDirection.PARENT) {
            u++;
            i++;
        }
        boolean hasSib = false;
        if (i < dirs.size() && dirs.get(i) == StepDirection.SIBLING) {
            hasSib = true;
            i++;
            while (i < dirs.size() && dirs.get(i) == StepDirection.SIBLING) {
                i++;
            }
        }
        int v = 0;
        while (i < dirs.size() && dirs.get(i) == StepDirection.CHILD) {
            v++;
            i++;
        }
        if (i != dirs.size()) {
            return null;
        }
        if (hasSib) {
            u += 1;
            v += 1;
        }
        return new UVCoord(u, v);
    }

    private static List<StepDirection> normalizeParentChildToSibling(List<StepDirection> dirs) {
        List<StepDirection> out = new ArrayList<>();
        for (int i = 0; i < dirs.size(); i++) {
            if (i + 1 < dirs.size()
                    && dirs.get(i) == StepDirection.PARENT
                    && dirs.get(i + 1) == StepDirection.CHILD) {
                out.add(StepDirection.SIBLING);
                i++;
            } else {
                out.add(dirs.get(i));
            }
        }
        return out;
    }

    private record AffinityMatch(String title, KinshipCategory category) {}

    private static AffinityMatch matchCanonicalAffinity(List<StepDirection> dirs, Gender targetGender) {
        if (dirs.equals(List.of(StepDirection.SPOUSE))) {
            return new AffinityMatch(spouseTitle(targetGender), KinshipCategory.IMMEDIATE);
        }
        if (dirs.equals(List.of(StepDirection.SPOUSE, StepDirection.PARENT))) {
            return new AffinityMatch(inLawTitle("Father-in-law", "Mother-in-law", "Parent-in-law", targetGender), KinshipCategory.IN_LAW);
        }
        if (dirs.equals(List.of(StepDirection.CHILD, StepDirection.SPOUSE))) {
            return new AffinityMatch(inLawTitle("Son-in-law", "Daughter-in-law", "Child-in-law", targetGender), KinshipCategory.IN_LAW);
        }
        if (dirs.equals(List.of(StepDirection.SPOUSE, StepDirection.SIBLING))
                || dirs.equals(List.of(StepDirection.SIBLING, StepDirection.SPOUSE))) {
            return new AffinityMatch(inLawTitle("Brother-in-law", "Sister-in-law", "Sibling-in-law", targetGender), KinshipCategory.IN_LAW);
        }
        if (dirs.equals(List.of(StepDirection.SPOUSE, StepDirection.SIBLING, StepDirection.SPOUSE))) {
            return new AffinityMatch(inLawTitle("Co-brother-in-law", "Co-sister-in-law", "Co-sibling-in-law", targetGender), KinshipCategory.IN_LAW);
        }
        if (dirs.equals(List.of(StepDirection.PARENT, StepDirection.SPOUSE))) {
            return new AffinityMatch(inLawTitle("Step-father", "Step-mother", "Step-parent", targetGender), KinshipCategory.STEP_OR_AFFINITY);
        }
        if (dirs.equals(List.of(StepDirection.PARENT, StepDirection.PARENT, StepDirection.SPOUSE))) {
            return new AffinityMatch(inLawTitle("Step-grandfather", "Step-grandmother", "Step-grandparent", targetGender), KinshipCategory.STEP_OR_AFFINITY);
        }
        if (dirs.equals(List.of(StepDirection.SPOUSE, StepDirection.CHILD))) {
            return new AffinityMatch(inLawTitle("Step-son", "Step-daughter", "Step-child", targetGender), KinshipCategory.STEP_OR_AFFINITY);
        }
        if (dirs.equals(List.of(StepDirection.SPOUSE, StepDirection.CHILD, StepDirection.CHILD))) {
            return new AffinityMatch(inLawTitle("Step-grandson", "Step-granddaughter", "Step-grandchild", targetGender), KinshipCategory.STEP_OR_AFFINITY);
        }
        if (dirs.equals(List.of(StepDirection.PARENT, StepDirection.SPOUSE, StepDirection.CHILD))) {
            return new AffinityMatch(inLawTitle("Step-brother", "Step-sister", "Step-sibling", targetGender), KinshipCategory.STEP_OR_AFFINITY);
        }
        if (dirs.equals(List.of(StepDirection.PARENT, StepDirection.SIBLING, StepDirection.SPOUSE))
                || dirs.equals(List.of(StepDirection.SPOUSE, StepDirection.PARENT, StepDirection.SIBLING))) {
            return new AffinityMatch(inLawTitle("Uncle-in-law", "Aunt-in-law", "Pibling-in-law", targetGender), KinshipCategory.IN_LAW);
        }
        if (dirs.equals(List.of(StepDirection.SIBLING, StepDirection.CHILD, StepDirection.SPOUSE))
                || dirs.equals(List.of(StepDirection.SPOUSE, StepDirection.SIBLING, StepDirection.CHILD))) {
            return new AffinityMatch(inLawTitle("Nephew-in-law", "Niece-in-law", "Nibling-in-law", targetGender), KinshipCategory.IN_LAW);
        }
        if (dirs.equals(List.of(StepDirection.CHILD, StepDirection.SPOUSE, StepDirection.PARENT))) {
            return new AffinityMatch("Co-parent-in-law", KinshipCategory.IN_LAW);
        }
        if (dirs.equals(List.of(StepDirection.SPOUSE, StepDirection.PARENT, StepDirection.PARENT))) {
            return new AffinityMatch(inLawTitle("Grandfather-in-law", "Grandmother-in-law", "Grandparent-in-law", targetGender), KinshipCategory.IN_LAW);
        }
        if (dirs.equals(List.of(StepDirection.CHILD, StepDirection.CHILD, StepDirection.SPOUSE))) {
            return new AffinityMatch(inLawTitle("Grandson-in-law", "Granddaughter-in-law", "Grandchild-in-law", targetGender), KinshipCategory.IN_LAW);
        }
        return null;
    }

    private static String composeCompoundTitle(FamilyGraph graph, List<PathStep> path) {
        List<String> labels = new ArrayList<>();
        int start = 0;

        while (start < path.size()) {
            // Compress [SPOUSE, CHILD] -> Step-son / Step-daughter and [PARENT, SPOUSE] -> Step-father / Step-mother
            if (start + 1 < path.size()
                    && path.get(start).direction() == StepDirection.SPOUSE
                    && path.get(start + 1).direction() == StepDirection.CHILD) {
                Gender g = graph.getPerson(path.get(start + 1).toId()).getGender();
                labels.add(inLawTitle("Step-son", "Step-daughter", "Step-child", g));
                start += 2;
                continue;
            }
            if (start + 1 < path.size()
                    && path.get(start).direction() == StepDirection.PARENT
                    && path.get(start + 1).direction() == StepDirection.SPOUSE) {
                Gender g = graph.getPerson(path.get(start + 1).toId()).getGender();
                labels.add(inLawTitle("Step-father", "Step-mother", "Step-parent", g));
                start += 2;
                continue;
            }
            if (path.get(start).direction() == StepDirection.SPOUSE) {
                UUID targetId = path.get(start).toId();
                labels.add(spouseTitle(graph.getPerson(targetId).getGender()));
                start++;
                continue;
            }
            int end = start;
            while (end < path.size() && path.get(end).direction() != StepDirection.SPOUSE) {
                end++;
            }
            List<PathStep> sub = path.subList(start, end);
            UUID subFrom = sub.get(0).fromId();
            UUID subTo = sub.get(sub.size() - 1).toId();
            KinshipResult subRes = analyzeBloodOrSubpath(graph, subFrom, subTo, sub);
            labels.add(subRes.relationshipTitle());
            start = end;
        }

        if (labels.isEmpty()) return "Distant Relative";
        if (labels.size() == 1) return labels.get(0);

        StringBuilder sb = new StringBuilder(labels.get(0));
        for (int i = 1; i < labels.size(); i++) {
            String prev = sb.toString();
            sb.append(prev.endsWith("s") ? "' " : "'s ").append(labels.get(i));
        }
        return sb.toString();
    }

    private static KinshipResult analyzeBloodOrSubpath(
            FamilyGraph graph, UUID fromId, UUID toId, List<PathStep> sub
    ) {
        List<StepDirection> dirs = sub.stream().map(PathStep::direction).toList();
        UVCoord uv = extractUVFromBloodSteps(dirs);
        if (uv != null) {
            Gender g = graph.getPerson(toId).getGender();
            BloodClassification cls = classifyBlood(uv.u(), uv.v(), g, false);
            return new KinshipResult(
                    fromId, graph.getPerson(fromId).getFullName(),
                    toId, graph.getPerson(toId).getFullName(),
                    cls.title(), cls.category(), sub.size(), uv.v() - uv.u(),
                    cls.cousinDegree(), cls.timesRemoved(), uv.u() + uv.v(), 0.0, 0.0, "Blood Branch",
                    List.of(), List.of(), sub, extractNodeIds(fromId, sub), ""
            );
        }
        Person to = graph.getPerson(toId);
        return new KinshipResult(
                fromId, graph.getPerson(fromId).getFullName(),
                toId, to.getFullName(),
                "Extended Relative (" + sub.size() + " hops)",
                KinshipCategory.EXTENDED_BLOOD, sub.size(), computeGenerationDelta(sub),
                null, null, null, 0.0, 0.0, "Extended",
                List.of(), List.of(), sub, extractNodeIds(fromId, sub), ""
        );
    }

    // -------------------------------------------------------------------------
    // 4. Genealogical Blood Classification Formula (u up, v down)
    // -------------------------------------------------------------------------

    private record BloodClassification(
            String title,
            KinshipCategory category,
            Integer cousinDegree,
            Integer timesRemoved
    ) {}

    private static BloodClassification classifyBlood(int u, int v, Gender gender, boolean isHalf) {
        if (u == 0) {
            if (v == 1) {
                return new BloodClassification(gendered(gender, "Son", "Daughter", "Child"), KinshipCategory.IMMEDIATE, null, null);
            }
            if (v == 2) {
                return new BloodClassification(gendered(gender, "Grandson", "Granddaughter", "Grandchild"), KinshipCategory.DESCENDANT, null, null);
            }
            String prefix = "Great-".repeat(v - 2);
            return new BloodClassification(prefix + gendered(gender, "Grandson", "Granddaughter", "Grandchild"), KinshipCategory.DESCENDANT, null, null);
        }

        if (v == 0) {
            if (u == 1) {
                return new BloodClassification(gendered(gender, "Father", "Mother", "Parent"), KinshipCategory.IMMEDIATE, null, null);
            }
            if (u == 2) {
                return new BloodClassification(gendered(gender, "Grandfather", "Grandmother", "Grandparent"), KinshipCategory.ANCESTOR, null, null);
            }
            String prefix = "Great-".repeat(u - 2);
            return new BloodClassification(prefix + gendered(gender, "Grandfather", "Grandmother", "Grandparent"), KinshipCategory.ANCESTOR, null, null);
        }

        if (u == 1 && v == 1) {
            String base = gendered(gender, "Brother", "Sister", "Sibling");
            return new BloodClassification(isHalf ? "Half-" + base : base, KinshipCategory.IMMEDIATE, null, null);
        }

        if (u == 1) {
            String base = gendered(gender, "Nephew", "Niece", "Nibling");
            if (v == 2) {
                return new BloodClassification((isHalf ? "Half-" : "") + base, KinshipCategory.EXTENDED_BLOOD, null, null);
            }
            if (v == 3) {
                return new BloodClassification((isHalf ? "Half " : "") + "Grand-" + base.toLowerCase(), KinshipCategory.EXTENDED_BLOOD, null, null);
            }
            String prefix = "Great-".repeat(v - 3);
            return new BloodClassification(prefix + "Grand-" + base.toLowerCase(), KinshipCategory.EXTENDED_BLOOD, null, null);
        }

        if (v == 1) {
            String base = gendered(gender, "Uncle", "Aunt", "Pibling");
            if (u == 2) {
                return new BloodClassification((isHalf ? "Half-" : "") + base, KinshipCategory.EXTENDED_BLOOD, null, null);
            }
            String prefix = "Great-".repeat(u - 2);
            return new BloodClassification(prefix + base, KinshipCategory.EXTENDED_BLOOD, null, null);
        }

        int degree = Math.min(u, v) - 1;
        int removed = Math.abs(u - v);
        StringBuilder sb = new StringBuilder();
        if (isHalf) sb.append("Half ");
        sb.append(ordinal(degree)).append(" Cousin");
        if (removed == 1) {
            sb.append(" Once Removed");
        } else if (removed == 2) {
            sb.append(" Twice Removed");
        } else if (removed >= 3) {
            sb.append(" ").append(removed).append(" Times Removed");
        }
        KinshipCategory cat = (degree >= 2 || removed >= 1) ? KinshipCategory.FAR_COUSIN : KinshipCategory.EXTENDED_BLOOD;
        return new BloodClassification(sb.toString(), cat, degree, removed);
    }

    private static String ordinal(int n) {
        int mod100 = n % 100;
        if (mod100 >= 11 && mod100 <= 13) return n + "th";
        return switch (n % 10) {
            case 1 -> n + "st";
            case 2 -> n + "nd";
            case 3 -> n + "rd";
            default -> n + "th";
        };
    }

    private static String gendered(Gender g, String male, String female, String neutral) {
        if (g == Gender.MALE) return male;
        if (g == Gender.FEMALE) return female;
        return neutral;
    }

    private static String spouseTitle(Gender g) {
        return gendered(g, "Husband", "Wife", "Spouse");
    }

    private static String inLawTitle(String male, String female, String neutral, Gender g) {
        return gendered(g, male, female, neutral);
    }

    private static int computeGenerationDelta(List<PathStep> path) {
        int delta = 0;
        for (PathStep step : path) {
            if (step.direction() == StepDirection.PARENT) delta--;
            else if (step.direction() == StepDirection.CHILD) delta++;
        }
        return delta;
    }

    private static List<UUID> extractNodeIds(UUID startId, List<PathStep> path) {
        List<UUID> ids = new ArrayList<>();
        ids.add(startId);
        for (PathStep s : path) {
            ids.add(s.toId());
        }
        return ids;
    }

    private static String buildBloodExplanation(
            String fromName, String toName, int u, int v, String title,
            List<String> lcaNames, double wrightPct, String lineage
    ) {
        String dnaNote = String.format(Locale.US, " (~%.2f%% shared genetic kinship, %s)", wrightPct, lineage);
        if (u == 0) {
            return toName + " is " + fromName + "'s " + title + " (" + v + " generation" + (v > 1 ? "s" : "") + " down)" + dnaNote + ".";
        }
        if (v == 0) {
            return toName + " is " + fromName + "'s " + title + " (" + u + " generation" + (u > 1 ? "s" : "") + " up)" + dnaNote + ".";
        }
        String lcaText = String.join(" & ", lcaNames);
        return toName + " is " + fromName + "'s " + title + ": trace " + u + " generation" + (u > 1 ? "s" : "")
                + " up to common ancestor(s) " + lcaText + ", then " + v + " generation" + (v > 1 ? "s" : "")
                + " down" + dnaNote + ".";
    }

    private static String buildStepExplanation(String fromName, String toName, String title, List<PathStep> path) {
        StringBuilder sb = new StringBuilder();
        sb.append(toName).append(" is ").append(fromName).append("'s ").append(title).append(" via ").append(path.size()).append(" step");
        if (path.size() > 1) sb.append("s");
        sb.append(": ");
        for (int i = 0; i < path.size(); i++) {
            PathStep step = path.get(i);
            if (i > 0) sb.append(" -> ");
            String rel = switch (step.direction()) {
                case PARENT -> "parent";
                case CHILD -> "child";
                case SPOUSE -> "spouse";
                case SIBLING -> "sibling";
            };
            sb.append(step.fromName()).append(" (").append(rel).append(": ").append(step.toName()).append(")");
        }
        sb.append(".");
        return sb.toString();
    }
}
