package com.genome.familytree.web;

import com.genome.familytree.dsa.KinshipResult;
import com.genome.familytree.dto.*;
import com.genome.familytree.service.DemoDataSeeder;
import com.genome.familytree.service.FamilyTreeService;
import com.genome.familytree.service.ProjectService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class FamilyTreeController {

    private final FamilyTreeService familyTreeService;
    private final DemoDataSeeder demoDataSeeder;
    private final ProjectService projectService;

    public FamilyTreeController(
            FamilyTreeService familyTreeService,
            DemoDataSeeder demoDataSeeder,
            ProjectService projectService
    ) {
        this.familyTreeService = familyTreeService;
        this.demoDataSeeder = demoDataSeeder;
        this.projectService = projectService;
    }

    @GetMapping("/graph")
    public GraphSnapshotDto getGraph() {
        return familyTreeService.getGraphSnapshot();
    }

    @PostMapping("/persons")
    @ResponseStatus(HttpStatus.CREATED)
    public PersonCreationResponse addPerson(@Valid @RequestBody PersonCreateRequest request) {
        return familyTreeService.addPersonAndInfer(request);
    }

    @PutMapping("/persons/{id}")
    public GraphSnapshotDto updatePerson(@PathVariable UUID id, @Valid @RequestBody PersonUpdateRequest request) {
        return familyTreeService.updatePerson(id, request);
    }

    @DeleteMapping("/persons/{id}")
    public GraphSnapshotDto deletePerson(@PathVariable UUID id) {
        return familyTreeService.deletePerson(id);
    }

    @PostMapping("/relations")
    public GraphSnapshotDto linkExisting(@Valid @RequestBody LinkRelationRequest request) {
        return familyTreeService.linkExistingPeople(request);
    }

    @PostMapping("/relations/complete-coparents")
    public GraphSnapshotDto completeMissingCoParents() {
        return familyTreeService.completeMissingCoParents();
    }

    @DeleteMapping("/relations/{edgeId}")
    public GraphSnapshotDto deleteRelation(@PathVariable UUID edgeId) {
        return familyTreeService.deleteEdge(edgeId);
    }

    @GetMapping("/kinship")
    public KinshipResult analyzeKinship(@RequestParam UUID fromId, @RequestParam UUID toId) {
        return familyTreeService.analyzeKinship(fromId, toId);
    }

    @GetMapping("/persons/{id}/relatives")
    public List<KinshipResult> discoverRelatives(@PathVariable UUID id) {
        return familyTreeService.discoverRelatives(id);
    }

    @PostMapping("/demo/reset")
    public GraphSnapshotDto resetDemo() {
        projectService.createAutoBackupIfNonEmpty("Auto-Backup before Sample Tree");
        demoDataSeeder.resetAndSeed();
        return familyTreeService.getGraphSnapshot();
    }

    @PostMapping("/tree/clear")
    public GraphSnapshotDto clearTree() {
        projectService.createAutoBackupIfNonEmpty("Auto-Backup before Blank Tree");
        demoDataSeeder.clearAll();
        return familyTreeService.getGraphSnapshot();
    }
}
