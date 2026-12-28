package com.genome.familytree.dto;

import com.genome.familytree.domain.Gender;
import com.genome.familytree.domain.RelationType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class ProjectDtos {

    private ProjectDtos() {}

    public record ExportPerson(
            @NotNull UUID id,
            @NotBlank String fullName,
            Gender gender,
            Integer birthYear,
            Integer deathYear,
            String notes
    ) {}

    public record ExportEdge(
            @NotNull UUID sourceId,
            @NotNull UUID targetId,
            @NotNull RelationType type
    ) {}

    public record TreeExportDto(
            String projectName,
            Instant exportedAt,
            @NotNull @Valid List<ExportPerson> persons,
            @NotNull @Valid List<ExportEdge> edges
    ) {}

    public record ProjectSaveRequest(
            @NotBlank(message = "Project name is required")
            @Size(max = 140)
            String name,
            @Size(max = 400)
            String description,
            UUID overwriteProjectId
    ) {}

    public record ProjectSummaryDto(
            UUID id,
            String name,
            String description,
            int memberCount,
            int edgeCount,
            int generationCount,
            boolean autoBackup,
            Instant createdAt,
            Instant updatedAt
    ) {}
}
