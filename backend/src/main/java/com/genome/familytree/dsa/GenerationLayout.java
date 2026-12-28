package com.genome.familytree.dsa;

import com.genome.familytree.domain.Person;

import java.util.*;

/**
 * Assigns hierarchical generation levels and crossing-minimized horizontal order indices
 * using connected-component constraint propagation + barycenter sorting.
 */
public final class GenerationLayout {

    private GenerationLayout() {}

    public record NodeLayout(int generation, int orderIndex) {}

    public static Map<UUID, NodeLayout> compute(FamilyGraph graph) {
        Collection<Person> all = graph.getAllPersons();
        if (all.isEmpty()) {
            return Map.of();
        }

        Map<UUID, Integer> rawGen = new HashMap<>();
        Set<UUID> globalVisited = new HashSet<>();

        for (Person start : all) {
            if (globalVisited.contains(start.getId())) {
                continue;
            }
            // BFS component discovery + generation constraint relaxation
            List<UUID> component = new ArrayList<>();
            Deque<UUID> queue = new ArrayDeque<>();
            rawGen.put(start.getId(), 0);
            globalVisited.add(start.getId());
            queue.add(start.getId());

            while (!queue.isEmpty()) {
                UUID u = queue.poll();
                component.add(u);
                int g = rawGen.get(u);

                for (UUID child : graph.getChildren(u)) {
                    if (globalVisited.add(child)) {
                        rawGen.put(child, g + 1);
                        queue.add(child);
                    }
                }
                for (UUID parent : graph.getParents(u)) {
                    if (globalVisited.add(parent)) {
                        rawGen.put(parent, g - 1);
                        queue.add(parent);
                    }
                }
                for (UUID spouse : graph.getSpouses(u)) {
                    if (globalVisited.add(spouse)) {
                        rawGen.put(spouse, g);
                        queue.add(spouse);
                    }
                }
                for (UUID sib : graph.getExplicitSiblings(u)) {
                    if (globalVisited.add(sib)) {
                        rawGen.put(sib, g);
                        queue.add(sib);
                    }
                }
            }

            // Iterative relaxation passes so multi-branch DAGs align parent-child + spouses cleanly
            for (int pass = 0; pass < component.size(); pass++) {
                boolean changed = false;
                for (UUID u : component) {
                    int g = rawGen.get(u);
                    for (UUID child : graph.getChildren(u)) {
                        if (rawGen.get(child) < g + 1) {
                            rawGen.put(child, g + 1);
                            changed = true;
                        }
                    }
                    for (UUID spouse : graph.getSpouses(u)) {
                        int maxG = Math.max(rawGen.get(u), rawGen.get(spouse));
                        if (rawGen.get(u) != maxG) {
                            rawGen.put(u, maxG);
                            changed = true;
                        }
                        if (rawGen.get(spouse) != maxG) {
                            rawGen.put(spouse, maxG);
                            changed = true;
                        }
                    }
                }
                if (!changed) break;
            }

            // Normalize component minimum generation to 0
            int minGen = Integer.MAX_VALUE;
            for (UUID u : component) {
                minGen = Math.min(minGen, rawGen.get(u));
            }
            for (UUID u : component) {
                rawGen.put(u, rawGen.get(u) - minGen);
            }
        }

        // Group by generation and sort by parent barycenter + birthYear + spouse adjacency
        Map<Integer, List<UUID>> byGen = new TreeMap<>();
        for (Map.Entry<UUID, Integer> entry : rawGen.entrySet()) {
            byGen.computeIfAbsent(entry.getValue(), k -> new ArrayList<>()).add(entry.getKey());
        }

        Map<UUID, Integer> orderMap = new HashMap<>();
        for (Map.Entry<Integer, List<UUID>> entry : byGen.entrySet()) {
            List<UUID> nodes = entry.getValue();
            nodes.sort((a, b) -> {
                double ba = parentBarycenter(graph, a, orderMap);
                double bb = parentBarycenter(graph, b, orderMap);
                int cmp = Double.compare(ba, bb);
                if (cmp != 0) return cmp;
                // Keep siblings sharing the same parent set strictly contiguous
                String pkA = parentSignature(graph, a);
                String pkB = parentSignature(graph, b);
                cmp = pkA.compareTo(pkB);
                if (cmp != 0) return cmp;
                Person pa = graph.getPerson(a);
                Person pb = graph.getPerson(b);
                Integer ya = pa.getBirthYear() != null ? pa.getBirthYear() : 9999;
                Integer yb = pb.getBirthYear() != null ? pb.getBirthYear() : 9999;
                cmp = Integer.compare(ya, yb);
                if (cmp != 0) return cmp;
                return pa.getFullName().compareToIgnoreCase(pb.getFullName());
            });

            // Pull spouses adjacent to each other in the same generation
            List<UUID> spouseGrouped = groupSpousesAdjacent(graph, nodes);
            for (int i = 0; i < spouseGrouped.size(); i++) {
                orderMap.put(spouseGrouped.get(i), i);
            }
        }

        Map<UUID, NodeLayout> result = new HashMap<>();
        for (UUID id : rawGen.keySet()) {
            result.put(id, new NodeLayout(rawGen.get(id), orderMap.getOrDefault(id, 0)));
        }
        return result;
    }

    private static String parentSignature(FamilyGraph graph, UUID id) {
        Set<UUID> parents = graph.getParents(id);
        if (parents.isEmpty()) return "";
        return parents.stream().map(UUID::toString).sorted().reduce((x, y) -> x + "|" + y).orElse("");
    }

    private static double parentBarycenter(FamilyGraph graph, UUID id, Map<UUID, Integer> prevOrder) {
        Set<UUID> parents = graph.getParents(id);
        if (parents.isEmpty()) {
            // If spouse has parents already ordered, cluster near spouse
            for (UUID sp : graph.getSpouses(id)) {
                Set<UUID> spParents = graph.getParents(sp);
                if (!spParents.isEmpty()) {
                    return avgOrder(spParents, prevOrder) + 0.1;
                }
            }
            return Double.MAX_VALUE / 2;
        }
        return avgOrder(parents, prevOrder);
    }

    private static double avgOrder(Set<UUID> ids, Map<UUID, Integer> orderMap) {
        double sum = 0;
        int count = 0;
        for (UUID id : ids) {
            Integer pos = orderMap.get(id);
            if (pos != null) {
                sum += pos;
                count++;
            }
        }
        return count == 0 ? Double.MAX_VALUE / 2 : sum / count;
    }

    private static List<UUID> groupSpousesAdjacent(FamilyGraph graph, List<UUID> ordered) {
        Set<UUID> inGeneration = new HashSet<>(ordered);
        Set<UUID> placed = new HashSet<>();
        List<UUID> out = new ArrayList<>(ordered.size());

        for (UUID u : ordered) {
            if (!placed.add(u)) continue;
            out.add(u);
            for (UUID sp : graph.getSpouses(u)) {
                if (inGeneration.contains(sp) && placed.add(sp)) {
                    out.add(sp);
                }
            }
        }
        return out;
    }
}
