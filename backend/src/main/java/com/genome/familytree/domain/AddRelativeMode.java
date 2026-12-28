package com.genome.familytree.domain;

/**
 * Natural user-facing choices when adding a new person by name.
 * The backend automatically resolves this into canonical graph edges.
 */
public enum AddRelativeMode {
    ROOT,
    CHILD_OF,
    PARENT_OF,
    SPOUSE_OF,
    SIBLING_OF
}
