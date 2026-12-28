package com.genome.familytree.dto;

import com.genome.familytree.dsa.KinshipResult;

import java.util.List;

public record PersonCreationResponse(
        PersonDto createdPerson,
        List<KinshipResult> inferredRelationships,
        GraphSnapshotDto graph
) {}
