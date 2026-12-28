package com.genome.familytree.dto;

import java.util.List;

public record GraphSnapshotDto(
        List<PersonDto> persons,
        List<EdgeDto> edges,
        int generationCount
) {}
