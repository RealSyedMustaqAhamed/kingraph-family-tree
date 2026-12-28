package com.genome.familytree.dto;

import com.genome.familytree.domain.AddRelativeMode;
import com.genome.familytree.domain.Gender;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record PersonCreateRequest(
        @NotBlank(message = "Full name is required")
        @Size(max = 120, message = "Name must be at most 120 characters")
        String fullName,

        Gender gender,
        Integer birthYear,
        Integer deathYear,

        @Size(max = 500, message = "Notes must be at most 500 characters")
        String notes,

        @NotNull(message = "Relation mode is required")
        AddRelativeMode relationMode,

        UUID anchorPersonId,

        /**
         * Optional second parent when relationMode == CHILD_OF (e.g. specify both Mother & Father).
         */
        UUID secondaryParentId,

        /**
         * When adding CHILD_OF (auto-link anchor's single spouse) or SPOUSE_OF (auto-link existing single-parent children).
         */
        Boolean linkAnchorSpouseAsCoParent,

        /**
         * When adding PARENT_OF a child who already has 1 parent, optionally link as spouse of that parent.
         */
        Boolean linkAsSpouseOfExistingParent,

        /**
         * When adding PARENT_OF a child who has siblings, optionally also link as parent of those siblings.
         */
        Boolean linkToSiblings
) {}
