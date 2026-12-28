package com.genome.familytree.service;

import com.genome.familytree.domain.*;
import com.genome.familytree.dsa.FamilyGraph;
import com.genome.familytree.dsa.GenerationLayout;
import com.genome.familytree.dsa.GenerationLayout.NodeLayout;
import com.genome.familytree.dsa.KinshipEngine;
import com.genome.familytree.dsa.KinshipResult;
import com.genome.familytree.dto.*;
import com.genome.familytree.repository.PersonRepository;
import com.genome.familytree.repository.RelationshipEdgeRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class FamilyTreeService {

    private final PersonRepository personRepository;
    private final RelationshipEdgeRepository edgeRepository;

    public FamilyTreeService(PersonRepository personRepository, RelationshipEdgeRepository edgeRepository) {
        this.personRepository = personRepository;
        this.edgeRepository = edgeRepository;
    }

    public FamilyGraph loadGraph() {
        List<Person> people = personRepository.findAll();
        List<RelationshipEdge> edges = edgeRepository.findAll();
        return new FamilyGraph(people, edges);
    }

    @Transactional(readOnly = true)
    public GraphSnapshotDto getGraphSnapshot() {
        return toSnapshot(loadGraph());
    }

    @Transactional
    public PersonCreationResponse addPersonAndInfer(PersonCreateRequest req) {
        if (req.relationMode() != AddRelativeMode.ROOT && req.anchorPersonId() == null) {
            throw new IllegalArgumentException("Please select an anchor family member when adding a relative.");
        }

        Person anchor = null;
        if (req.anchorPersonId() != null) {
            anchor = personRepository.findById(req.anchorPersonId())
                    .orElseThrow(() -> new NoSuchElementException("Anchor person not found: " + req.anchorPersonId()));
        }

        FamilyGraph currentGraph = loadGraph();
        if (req.relationMode() == AddRelativeMode.PARENT_OF && anchor != null) {
            if (currentGraph.getParents(anchor.getId()).size() >= 2) {
                throw new IllegalArgumentException(anchor.getFullName() + " already has 2 recorded parents.");
            }
        }

        Person saved = personRepository.save(new Person(
                req.fullName().trim(),
                req.gender(),
                req.birthYear(),
                req.deathYear(),
                req.notes()
        ));

        if (anchor != null) {
            switch (req.relationMode()) {
                case ROOT -> {}
                case CHILD_OF -> {
                    createEdgeSafe(anchor, saved, RelationType.PARENT_OF);
                    if (req.secondaryParentId() != null && !req.secondaryParentId().equals(anchor.getId())) {
                        Person secondParent = personRepository.findById(req.secondaryParentId())
                                .orElseThrow(() -> new NoSuchElementException("Second parent not found: " + req.secondaryParentId()));
                        createEdgeSafe(secondParent, saved, RelationType.PARENT_OF);
                    } else {
                        boolean linkSpouse = req.linkAnchorSpouseAsCoParent() == null || req.linkAnchorSpouseAsCoParent();
                        if (linkSpouse) {
                            Set<UUID> spouses = currentGraph.getSpouses(anchor.getId());
                            if (spouses.size() == 1) {
                                UUID spouseId = spouses.iterator().next();
                                Person spouse = personRepository.findById(spouseId).orElse(null);
                                if (spouse != null) {
                                    createEdgeSafe(spouse, saved, RelationType.PARENT_OF);
                                }
                            }
                        }
                    }
                }
                case PARENT_OF -> {
                    createEdgeSafe(saved, anchor, RelationType.PARENT_OF);
                    boolean linkSpouse = Boolean.TRUE.equals(req.linkAsSpouseOfExistingParent());
                    if (linkSpouse) {
                        Set<UUID> existingParents = currentGraph.getParents(anchor.getId());
                        if (existingParents.size() == 1) {
                            UUID otherParentId = existingParents.iterator().next();
                            if (currentGraph.getSpouses(otherParentId).isEmpty()) {
                                Person otherParent = personRepository.findById(otherParentId).orElse(null);
                                if (otherParent != null) {
                                    createEdgeSafe(otherParent, saved, RelationType.SPOUSE_OF);
                                }
                            }
                        }
                    }
                    if (Boolean.TRUE.equals(req.linkToSiblings())) {
                        for (UUID sibId : currentGraph.getAllSiblings(anchor.getId())) {
                            if (currentGraph.getParents(sibId).size() < 2
                                    && !currentGraph.wouldCreateParentCycle(saved.getId(), sibId)) {
                                Person sib = personRepository.findById(sibId).orElse(null);
                                if (sib != null) {
                                    createEdgeSafe(saved, sib, RelationType.PARENT_OF);
                                }
                            }
                        }
                    }
                }
                case SPOUSE_OF -> {
                    createEdgeSafe(anchor, saved, RelationType.SPOUSE_OF);
                    boolean linkChildren = req.linkAnchorSpouseAsCoParent() == null || req.linkAnchorSpouseAsCoParent();
                    if (linkChildren) {
                        for (UUID childId : currentGraph.getChildren(anchor.getId())) {
                            if (currentGraph.getParents(childId).size() == 1) {
                                Person child = personRepository.findById(childId).orElse(null);
                                if (child != null) {
                                    createEdgeSafe(saved, child, RelationType.PARENT_OF);
                                }
                            }
                        }
                    }
                }
                case SIBLING_OF -> {
                    Set<UUID> anchorParents = currentGraph.getParents(anchor.getId());
                    if (!anchorParents.isEmpty()) {
                        for (UUID pid : anchorParents) {
                            Person parent = personRepository.findById(pid).orElse(null);
                            if (parent != null) {
                                createEdgeSafe(parent, saved, RelationType.PARENT_OF);
                            }
                        }
                    } else {
                        createEdgeSafe(anchor, saved, RelationType.SIBLING_OF);
                    }
                }
            }
        }

        FamilyGraph updatedGraph = loadGraph();
        GraphSnapshotDto snapshot = toSnapshot(updatedGraph);
        PersonDto createdDto = snapshot.persons().stream()
                .filter(p -> p.id().equals(saved.getId()))
                .findFirst()
                .orElseThrow();
        List<KinshipResult> inferred = KinshipEngine.discoverAllRelatives(updatedGraph, saved.getId());

        return new PersonCreationResponse(createdDto, inferred, snapshot);
    }

    @Transactional
    public GraphSnapshotDto updatePerson(UUID id, PersonUpdateRequest req) {
        Person person = personRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Person not found: " + id));
        person.setFullName(req.fullName().trim());
        if (req.gender() != null) person.setGender(req.gender());
        person.setBirthYear(req.birthYear());
        person.setDeathYear(req.deathYear());
        person.setNotes(req.notes());
        personRepository.save(person);

        return getGraphSnapshot();
    }

    @Transactional
    public GraphSnapshotDto linkExistingPeople(LinkRelationRequest req) {
        if (req.sourceId().equals(req.targetId())) {
            throw new IllegalArgumentException("Cannot link a person to themselves.");
        }
        Person source = personRepository.findById(req.sourceId())
                .orElseThrow(() -> new NoSuchElementException("Person not found: " + req.sourceId()));
        Person target = personRepository.findById(req.targetId())
                .orElseThrow(() -> new NoSuchElementException("Person not found: " + req.targetId()));

        FamilyGraph graph = loadGraph();
        if (req.type() == RelationType.PARENT_OF) {
            if (graph.wouldCreateParentCycle(source.getId(), target.getId())) {
                throw new IllegalArgumentException("Invalid relationship: adding " + source.getFullName()
                        + " as a parent of " + target.getFullName() + " would create an ancestor cycle.");
            }
            if (graph.getParents(target.getId()).size() >= 2
                    && !graph.getParents(target.getId()).contains(source.getId())) {
                throw new IllegalArgumentException(target.getFullName() + " already has 2 recorded parents.");
            }
        }

        createEdgeSafe(source, target, req.type());
        return getGraphSnapshot();
    }

    @Transactional
    public GraphSnapshotDto completeMissingCoParents() {
        FamilyGraph graph = loadGraph();
        for (Person child : graph.getAllPersons()) {
            Set<UUID> parents = graph.getParents(child.getId());
            if (parents.size() == 1) {
                UUID onlyParentId = parents.iterator().next();
                Set<UUID> spouses = graph.getSpouses(onlyParentId);
                if (spouses.size() == 1) {
                    UUID spouseId = spouses.iterator().next();
                    if (!graph.wouldCreateParentCycle(spouseId, child.getId())) {
                        Person coParent = personRepository.findById(spouseId).orElse(null);
                        if (coParent != null) {
                            createEdgeSafe(coParent, child, RelationType.PARENT_OF);
                        }
                    }
                }
            }
        }
        return getGraphSnapshot();
    }

    @Transactional
    public GraphSnapshotDto deleteEdge(UUID edgeId) {
        if (!edgeRepository.existsById(edgeId)) {
            throw new NoSuchElementException("Relationship edge not found: " + edgeId);
        }
        edgeRepository.deleteById(edgeId);
        return getGraphSnapshot();
    }

    @Transactional
    public GraphSnapshotDto deletePerson(UUID id) {
        if (!personRepository.existsById(id)) {
            throw new NoSuchElementException("Person not found: " + id);
        }
        edgeRepository.deleteAllInvolving(id);
        personRepository.deleteById(id);
        return getGraphSnapshot();
    }

    @Transactional(readOnly = true)
    public KinshipResult analyzeKinship(UUID fromId, UUID toId) {
        FamilyGraph graph = loadGraph();
        if (graph.getPerson(fromId) == null || graph.getPerson(toId) == null) {
            throw new NoSuchElementException("One or both selected people do not exist.");
        }
        return KinshipEngine.analyze(graph, fromId, toId);
    }

    @Transactional(readOnly = true)
    public List<KinshipResult> discoverRelatives(UUID personId) {
        FamilyGraph graph = loadGraph();
        if (graph.getPerson(personId) == null) {
            throw new NoSuchElementException("Person not found: " + personId);
        }
        return KinshipEngine.discoverAllRelatives(graph, personId);
    }

    private void createEdgeSafe(Person source, Person target, RelationType type) {
        if (source.getId().equals(target.getId())) return;
        if (edgeRepository.existsBySourceIdAndTargetIdAndType(source.getId(), target.getId(), type)) {
            return;
        }
        if ((type == RelationType.SPOUSE_OF || type == RelationType.SIBLING_OF)
                && edgeRepository.existsBySourceIdAndTargetIdAndType(target.getId(), source.getId(), type)) {
            return;
        }
        edgeRepository.save(new RelationshipEdge(source, target, type));
    }

    private GraphSnapshotDto toSnapshot(FamilyGraph graph) {
        Map<UUID, NodeLayout> layout = GenerationLayout.compute(graph);
        int maxGen = 0;
        List<PersonDto> personDtos = new ArrayList<>();
        for (Person p : graph.getAllPersons()) {
            NodeLayout nl = layout.getOrDefault(p.getId(), new NodeLayout(0, 0));
            maxGen = Math.max(maxGen, nl.generation());

            UUID suggestedCoParentId = null;
            String suggestedCoParentName = null;
            Set<UUID> parents = graph.getParents(p.getId());
            if (parents.size() == 1) {
                UUID onlyParent = parents.iterator().next();
                Set<UUID> spouses = graph.getSpouses(onlyParent);
                if (spouses.size() == 1) {
                    UUID candidate = spouses.iterator().next();
                    if (!graph.wouldCreateParentCycle(candidate, p.getId())) {
                        Person cp = graph.getPerson(candidate);
                        if (cp != null) {
                            suggestedCoParentId = cp.getId();
                            suggestedCoParentName = cp.getFullName();
                        }
                    }
                }
            }

            personDtos.add(new PersonDto(
                    p.getId(),
                    p.getFullName(),
                    p.getGender(),
                    p.getBirthYear(),
                    p.getDeathYear(),
                    p.getNotes(),
                    nl.generation(),
                    nl.orderIndex(),
                    suggestedCoParentId,
                    suggestedCoParentName
            ));
        }
        personDtos.sort(Comparator.comparingInt(PersonDto::generation)
                .thenComparingInt(PersonDto::orderIndex)
                .thenComparing(PersonDto::fullName));

        List<EdgeDto> edgeDtos = graph.getAllEdges().stream()
                .map(e -> new EdgeDto(e.getId(), e.getSource().getId(), e.getTarget().getId(), e.getType()))
                .toList();

        return new GraphSnapshotDto(personDtos, edgeDtos, personDtos.isEmpty() ? 0 : maxGen + 1);
    }
}
