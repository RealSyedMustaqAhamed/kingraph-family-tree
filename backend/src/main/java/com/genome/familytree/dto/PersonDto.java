package com.genome.familytree.dto;

import com.genome.familytree.domain.Gender;

import java.util.UUID;

public record PersonDto(
        UUID id,
        String fullName,
        Gender gender,
        Integer birthYear,
        Integer deathYear,
        String notes,
        int generation,
        int orderIndex,
        UUID suggestedCoParentId,
        String suggestedCoParentName
) {}
