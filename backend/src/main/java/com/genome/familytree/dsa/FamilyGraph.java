package com.genome.familytree.dsa;

import com.genome.familytree.domain.Person;
import com.genome.familytree.domain.RelationType;
import com.genome.familytree.domain.RelationshipEdge;

import java.util.*;

/**
 * In-memory Adjacency-List Graph + Reverse Index for the Family Multigraph.
 * <p>
 * Maintains:
 * - Directed acyclic parent->child edges (childrenOf / parentsOf)
 * - Symmetric spouse edges (spousesOf)
 * - Symmetric explicit sibling edges (explicitSiblingsOf) for siblings added before parents
 * - O(V + E) cycle detection for DAG integrity
 */
public class FamilyGraph {

    private final Map<UUID, Person> persons = new LinkedHashMap<>();
    private final Map<UUID, Set<UUID>> parentsOf = new HashMap<>();
    private final Map<UUID, Set<UUID>> childrenOf = new HashMap<>();
    private final Map<UUID, Set<UUID>> spousesOf = new HashMap<>();
    private final Map<UUID, Set<UUID>> explicitSiblingsOf = new HashMap<>();
    private final List<RelationshipEdge> edges = new ArrayList<>();

    public FamilyGraph(Collection<Person> people, Collection<RelationshipEdge> relationshipEdges) {
        for (Person p : people) {
            addPerson(p);
        }
        for (RelationshipEdge edge : relationshipEdges) {
            addEdge(edge);
        }
    }

    public void addPerson(Person p) {
        persons.put(p.getId(), p);
        parentsOf.computeIfAbsent(p.getId(), k -> new LinkedHashSet<>());
        childrenOf.computeIfAbsent(p.getId(), k -> new LinkedHashSet<>());
        spousesOf.computeIfAbsent(p.getId(), k -> new LinkedHashSet<>());
        explicitSiblingsOf.computeIfAbsent(p.getId(), k -> new LinkedHashSet<>());
    }

    public void addEdge(RelationshipEdge edge) {
        edges.add(edge);
        UUID s = edge.getSource().getId();
        UUID t = edge.getTarget().getId();
        if (!persons.containsKey(s)) addPerson(edge.getSource());
        if (!persons.containsKey(t)) addPerson(edge.getTarget());

        if (edge.getType() == RelationType.PARENT_OF) {
            childrenOf.get(s).add(t);
            parentsOf.get(t).add(s);
        } else if (edge.getType() == RelationType.SPOUSE_OF) {
            spousesOf.get(s).add(t);
            spousesOf.get(t).add(s);
        } else if (edge.getType() == RelationType.SIBLING_OF) {
            explicitSiblingsOf.get(s).add(t);
            explicitSiblingsOf.get(t).add(s);
        }
    }

    public Person getPerson(UUID id) {
        return persons.get(id);
    }

    public Collection<Person> getAllPersons() {
        return persons.values();
    }

    public List<RelationshipEdge> getAllEdges() {
        return edges;
    }

    public Set<UUID> getParents(UUID id) {
        return parentsOf.getOrDefault(id, Set.of());
    }

    public Set<UUID> getChildren(UUID id) {
        return childrenOf.getOrDefault(id, Set.of());
    }

    public Set<UUID> getSpouses(UUID id) {
        return spousesOf.getOrDefault(id, Set.of());
    }

    public Set<UUID> getExplicitSiblings(UUID id) {
        return explicitSiblingsOf.getOrDefault(id, Set.of());
    }

    /**
     * Returns all siblings via either shared parent(s) or explicit SIBLING_OF edges.
     */
    public Set<UUID> getAllSiblings(UUID id) {
        Set<UUID> result = new LinkedHashSet<>();
        for (UUID parent : getParents(id)) {
            for (UUID child : getChildren(parent)) {
                if (!child.equals(id)) {
                    result.add(child);
                }
            }
        }
        // Traverse explicit sibling connected component
        Deque<UUID> queue = new ArrayDeque<>();
        Set<UUID> visited = new HashSet<>();
        visited.add(id);
        queue.add(id);
        while (!queue.isEmpty()) {
            UUID curr = queue.poll();
            for (UUID sib : getExplicitSiblings(curr)) {
                if (visited.add(sib)) {
                    result.add(sib);
                    queue.add(sib);
                }
            }
        }
        return result;
    }

    /**
     * Checks via BFS whether adding PARENT_OF(parentId -> childId) would introduce a cycle in the DAG.
     * A cycle occurs if parentId == childId or parentId is already reachable as a descendant of childId.
     */
    public boolean wouldCreateParentCycle(UUID parentId, UUID childId) {
        if (parentId.equals(childId)) {
            return true;
        }
        Set<UUID> visited = new HashSet<>();
        Deque<UUID> queue = new ArrayDeque<>();
        queue.add(childId);
        visited.add(childId);

        while (!queue.isEmpty()) {
            UUID curr = queue.poll();
            for (UUID descendant : getChildren(curr)) {
                if (descendant.equals(parentId)) {
                    return true;
                }
                if (visited.add(descendant)) {
                    queue.add(descendant);
                }
            }
        }
        return false;
    }
}
