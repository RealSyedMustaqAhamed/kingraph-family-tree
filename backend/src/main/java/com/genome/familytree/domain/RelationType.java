package com.genome.familytree.domain;

/**
 * Canonical stored edge types in the family multigraph.
 * All extended and far-relative titles are inferred algorithmically from these primitives.
 */
public enum RelationType {
    /** Directed: source is a parent of target (must remain acyclic). */
    PARENT_OF,
    /** Symmetric: source and target are spouses/partners. */
    SPOUSE_OF,
    /** Symmetric fallback when siblings are linked before their parents are recorded. */
    SIBLING_OF
}
