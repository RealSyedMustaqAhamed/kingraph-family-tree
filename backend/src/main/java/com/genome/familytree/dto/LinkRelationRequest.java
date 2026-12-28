package com.genome.familytree.dto;

import com.genome.familytree.domain.RelationType;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record LinkRelationRequest(
        @NotNull(message = "sourceId is required")
        UUID sourceId,
        @NotNull(message = "targetId is required")
        UUID targetId,
        @NotNull(message = "type is required")
        RelationType type
) {}
