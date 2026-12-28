package com.genome.familytree.dto;

import com.genome.familytree.domain.RelationType;

import java.util.UUID;

public record EdgeDto(
        UUID id,
        UUID sourceId,
        UUID targetId,
        RelationType type
) {}
