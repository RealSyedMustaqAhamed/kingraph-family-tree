package com.genome.familytree.dto;

import com.genome.familytree.domain.Gender;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record PersonUpdateRequest(
        @NotBlank(message = "Full name is required")
        @Size(max = 120)
        String fullName,
        Gender gender,
        Integer birthYear,
        Integer deathYear,
        @Size(max = 500)
        String notes
) {}
