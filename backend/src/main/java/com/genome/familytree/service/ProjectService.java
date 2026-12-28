package com.genome.familytree.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.genome.familytree.domain.Person;
import com.genome.familytree.domain.RelationshipEdge;
import com.genome.familytree.domain.SavedProject;
import com.genome.familytree.dsa.FamilyGraph;
import com.genome.familytree.dsa.GenerationLayout;
import com.genome.familytree.dto.GraphSnapshotDto;
import com.genome.familytree.dto.ProjectDtos.*;
import com.genome.familytree.repository.PersonRepository;
import com.genome.familytree.repository.RelationshipEdgeRepository;
import com.genome.familytree.repository.SavedProjectRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
public class ProjectService {

    private static final Logger log = LoggerFactory.getLogger(ProjectService.class);
    private static final int MAX_AUTO_BACKUPS = 12;
    private static final DateTimeFormatter LABEL_TIME =
            DateTimeFormatter.ofPattern("MMM d, HH:mm").withZone(ZoneId.systemDefault());

    private final PersonRepository personRepository;
    private final RelationshipEdgeRepository edgeRepository;
    private final SavedProjectRepository projectRepository;
    private final FamilyTreeService familyTreeService;
    private final ObjectMapper objectMapper;
    private final Path projectsDir;

    public ProjectService(
            PersonRepository personRepository,
            RelationshipEdgeRepository edgeRepository,
            SavedProjectRepository projectRepository,
            FamilyTreeService familyTreeService,
            ObjectMapper objectMapper,
            @Value("${kingraph.projects-dir:../projects}") String projectsDirPath
    ) {
        this.personRepository = personRepository;
        this.edgeRepository = edgeRepository;
        this.projectRepository = projectRepository;
        this.familyTreeService = familyTreeService;
        this.objectMapper = objectMapper;
        this.projectsDir = Paths.get(projectsDirPath).toAbsolutePath().normalize();
    }

    @Transactional
    public List<ProjectSummaryDto> listProjects() {
        syncFromProjectsFolder();
        return projectRepository.findAllByOrderByUpdatedAtDesc().stream()
                .map(this::toSummary)
                .toList();
    }

    @Transactional(readOnly = true)
    public TreeExportDto exportCurrentTree(String projectName) {
        List<ExportPerson> persons = personRepository.findAll().stream()
                .map(p -> new ExportPerson(
                        p.getId(),
                        p.getFullName(),
                        p.getGender(),
                        p.getBirthYear(),
                        p.getDeathYear(),
                        p.getNotes()
                ))
                .toList();
        List<ExportEdge> edges = edgeRepository.findAll().stream()
                .map(e -> new ExportEdge(
                        e.getSource().getId(),
                        e.getTarget().getId(),
                        e.getType()
                ))
                .toList();
        return new TreeExportDto(
                projectName != null && !projectName.isBlank() ? projectName : "KinGraph Family Tree",
                Instant.now(),
                persons,
                edges
        );
    }

    @Transactional
    public ProjectSummaryDto saveCurrentProject(ProjectSaveRequest req) {
        GraphSnapshotDto snapshot = familyTreeService.getGraphSnapshot();
        if (snapshot.persons().isEmpty()) {
            throw new IllegalArgumentException("Cannot save an empty tree. Add at least one family member first.");
        }

        TreeExportDto exportDto = exportCurrentTree(req.name().trim());
        String json = serialize(exportDto);

        SavedProject entity;
        if (req.overwriteProjectId() != null) {
            entity = projectRepository.findById(req.overwriteProjectId())
                    .orElseThrow(() -> new NoSuchElementException("Saved project not found: " + req.overwriteProjectId()));
            entity.setAutoBackup(false);
        } else {
            entity = new SavedProject();
            entity.setCreatedAt(Instant.now());
            entity.setAutoBackup(false);
        }

        entity.setName(req.name().trim());
        entity.setDescription(req.description() != null ? req.description().trim() : null);
        entity.setMemberCount(snapshot.persons().size());
        entity.setEdgeCount(snapshot.edges().size());
        entity.setGenerationCount(snapshot.generationCount());
        entity.setPayloadJson(json);
        entity.setUpdatedAt(Instant.now());

        SavedProject saved = projectRepository.save(entity);
        writeToProjectsFolder(saved.getName(), json);
        return toSummary(saved);
    }

    @Transactional
    public void createAutoBackupIfNonEmpty(String reason) {
        if (personRepository.count() == 0) {
            return;
        }
        GraphSnapshotDto snapshot = familyTreeService.getGraphSnapshot();
        String label = String.format("%s (%d members · %s)",
                reason, snapshot.persons().size(), LABEL_TIME.format(Instant.now()));
        TreeExportDto exportDto = exportCurrentTree(label);

        SavedProject backup = new SavedProject();
        backup.setName(label);
        backup.setDescription("Automatic safety snapshot before replacing active tree");
        backup.setMemberCount(snapshot.persons().size());
        backup.setEdgeCount(snapshot.edges().size());
        backup.setGenerationCount(snapshot.generationCount());
        backup.setAutoBackup(true);
        backup.setPayloadJson(serialize(exportDto));
        backup.setCreatedAt(Instant.now());
        backup.setUpdatedAt(Instant.now());
        projectRepository.save(backup);

        List<SavedProject> autoBackups = projectRepository.findByAutoBackupTrueOrderByUpdatedAtDesc();
        if (autoBackups.size() > MAX_AUTO_BACKUPS) {
            projectRepository.deleteAll(autoBackups.subList(MAX_AUTO_BACKUPS, autoBackups.size()));
        }
    }

    @Transactional
    public GraphSnapshotDto loadSavedProject(UUID projectId) {
        SavedProject project = projectRepository.findById(projectId)
                .orElseThrow(() -> new NoSuchElementException("Saved project not found: " + projectId));
        TreeExportDto dto = deserialize(project.getPayloadJson());
        createAutoBackupIfNonEmpty("Before loading " + project.getName());
        return restoreFromExport(dto);
    }

    @Transactional
    public GraphSnapshotDto importTree(TreeExportDto dto) {
        if (dto.persons().isEmpty()) {
            throw new IllegalArgumentException("Imported file contains no family members.");
        }
        createAutoBackupIfNonEmpty("Before JSON import");
        return restoreFromExport(dto);
    }

    @Transactional
    public void deleteProject(UUID projectId) {
        if (!projectRepository.existsById(projectId)) {
            throw new NoSuchElementException("Saved project not found: " + projectId);
        }
        projectRepository.deleteById(projectId);
    }

    private void syncFromProjectsFolder() {
        if (!Files.isDirectory(projectsDir)) {
            return;
        }
        Set<String> existingNames = new HashSet<>();
        for (SavedProject existing : projectRepository.findAll()) {
            if (!existing.isAutoBackup()) {
                existingNames.add(existing.getName().toLowerCase(Locale.ROOT));
            }
        }

        try (DirectoryStream<Path> stream = Files.newDirectoryStream(projectsDir, "*.json")) {
            for (Path file : stream) {
                try {
                    String raw = Files.readString(file);
                    TreeExportDto dto = objectMapper.readValue(raw, TreeExportDto.class);
                    if (dto.persons() == null || dto.persons().isEmpty()) continue;
                    String projName = (dto.projectName() != null && !dto.projectName().isBlank())
                            ? dto.projectName().trim()
                            : file.getFileName().toString().replace(".kingraph.json", "").replace(".json", "");
                    if (existingNames.contains(projName.toLowerCase(Locale.ROOT))) {
                        continue;
                    }
                    int genCount = computeGenerationCount(dto);
                    SavedProject entity = new SavedProject();
                    entity.setName(projName);
                    entity.setDescription("Loaded from projects/" + file.getFileName());
                    entity.setMemberCount(dto.persons().size());
                    entity.setEdgeCount(dto.edges() != null ? dto.edges().size() : 0);
                    entity.setGenerationCount(genCount);
                    entity.setAutoBackup(false);
                    entity.setPayloadJson(raw);
                    entity.setCreatedAt(dto.exportedAt() != null ? dto.exportedAt() : Instant.now());
                    entity.setUpdatedAt(Instant.now());
                    projectRepository.save(entity);
                    existingNames.add(projName.toLowerCase(Locale.ROOT));
                } catch (Exception ex) {
                    log.warn("Skipped unreadable project file {}: {}", file.getFileName(), ex.getMessage());
                }
            }
        } catch (IOException ex) {
            log.warn("Could not scan projects folder {}: {}", projectsDir, ex.getMessage());
        }
    }

    private int computeGenerationCount(TreeExportDto dto) {
        Map<UUID, Person> map = new LinkedHashMap<>();
        for (ExportPerson ep : dto.persons()) {
            Person p = new Person(ep.fullName(), ep.gender(), ep.birthYear(), ep.deathYear(), ep.notes());
            p.setId(ep.id());
            map.put(ep.id(), p);
        }
        List<RelationshipEdge> edges = new ArrayList<>();
        if (dto.edges() != null) {
            for (ExportEdge ee : dto.edges()) {
                Person s = map.get(ee.sourceId());
                Person t = map.get(ee.targetId());
                if (s != null && t != null) {
                    edges.add(new RelationshipEdge(s, t, ee.type()));
                }
            }
        }
        FamilyGraph graph = new FamilyGraph(map.values(), edges);
        return GenerationLayout.compute(graph).values().stream()
                .mapToInt(GenerationLayout.NodeLayout::generation)
                .max().orElse(0) + 1;
    }

    private void writeToProjectsFolder(String name, String json) {
        try {
            Files.createDirectories(projectsDir);
            String slug = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
            if (slug.isEmpty()) slug = "family-tree";
            Path target = projectsDir.resolve(slug + ".kingraph.json");
            Files.writeString(target, json);
        } catch (IOException ex) {
            log.warn("Could not write project backup file to {}: {}", projectsDir, ex.getMessage());
        }
    }

    private GraphSnapshotDto restoreFromExport(TreeExportDto dto) {
        edgeRepository.deleteAllInBatch();
        personRepository.deleteAllInBatch();

        Map<UUID, Person> idMap = new LinkedHashMap<>();
        for (ExportPerson ep : dto.persons()) {
            Person p = new Person(
                    ep.fullName().trim(),
                    ep.gender(),
                    ep.birthYear(),
                    ep.deathYear(),
                    ep.notes()
            );
            Person saved = personRepository.save(p);
            idMap.put(ep.id(), saved);
        }

        Set<String> seenEdges = new HashSet<>();
        for (ExportEdge ee : dto.edges()) {
            Person src = idMap.get(ee.sourceId());
            Person tgt = idMap.get(ee.targetId());
            if (src == null || tgt == null || src.getId().equals(tgt.getId())) continue;
            String key = src.getId() + "|" + tgt.getId() + "|" + ee.type();
            if (seenEdges.add(key)) {
                edgeRepository.save(new RelationshipEdge(src, tgt, ee.type()));
            }
        }

        return familyTreeService.getGraphSnapshot();
    }

    private String serialize(TreeExportDto dto) {
        try {
            return objectMapper.writeValueAsString(dto);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize family tree snapshot", e);
        }
    }

    private TreeExportDto deserialize(String json) {
        try {
            return objectMapper.readValue(json, TreeExportDto.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Saved project snapshot is corrupted", e);
        }
    }

    private ProjectSummaryDto toSummary(SavedProject p) {
        return new ProjectSummaryDto(
                p.getId(),
                p.getName(),
                p.getDescription(),
                p.getMemberCount(),
                p.getEdgeCount(),
                p.getGenerationCount(),
                p.isAutoBackup(),
                p.getCreatedAt(),
                p.getUpdatedAt()
        );
    }
}
