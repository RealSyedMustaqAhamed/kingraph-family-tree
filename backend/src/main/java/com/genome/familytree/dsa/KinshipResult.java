package com.genome.familytree.dsa;

import java.util.List;
import java.util.UUID;

public record KinshipResult(
        UUID fromId,
        String fromName,
        UUID toId,
        String toName,
        String relationshipTitle,
        KinshipCategory category,
        int hopDistance,
        int generationDelta,
        Integer cousinDegree,
        Integer timesRemoved,
        Integer consanguinityDegree,
        double geneticSimilarityPct,
        double offspringInbreedingPct,
        String lineageSide,
        List<UUID> commonAncestorIds,
        List<String> commonAncestorNames,
        List<PathStep> path,
        List<UUID> pathNodeIds,
        String explanation
) {
    public enum StepDirection {
        PARENT,
        CHILD,
        SPOUSE,
        SIBLING
    }

    public record PathStep(
            UUID fromId,
            String fromName,
            UUID toId,
            String toName,
            StepDirection direction
    ) {}
}
