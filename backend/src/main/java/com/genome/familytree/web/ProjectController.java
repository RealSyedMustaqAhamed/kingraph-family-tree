package com.genome.familytree.web;

import com.genome.familytree.dto.GraphSnapshotDto;
import com.genome.familytree.dto.ProjectDtos.*;
import com.genome.familytree.service.ProjectService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

    private final ProjectService projectService;

    public ProjectController(ProjectService projectService) {
        this.projectService = projectService;
    }

    @GetMapping
    public List<ProjectSummaryDto> listProjects() {
        return projectService.listProjects();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ProjectSummaryDto saveProject(@Valid @RequestBody ProjectSaveRequest request) {
        return projectService.saveCurrentProject(request);
    }

    @PostMapping("/{id}/load")
    public GraphSnapshotDto loadProject(@PathVariable UUID id) {
        return projectService.loadSavedProject(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteProject(@PathVariable UUID id) {
        projectService.deleteProject(id);
    }

    @GetMapping("/export")
    public TreeExportDto exportTree(@RequestParam(required = false) String name) {
        return projectService.exportCurrentTree(name);
    }

    @PostMapping("/import")
    public GraphSnapshotDto importTree(@Valid @RequestBody TreeExportDto request) {
        return projectService.importTree(request);
    }
}
