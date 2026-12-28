package com.genome.familytree.domain;

import jakarta.persistence.*;
import java.util.UUID;

@Entity
@Table(
    name = "relationship_edges",
    uniqueConstraints = @UniqueConstraint(columnNames = {"source_id", "target_id", "relation_type"})
)
public class RelationshipEdge {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "source_id", nullable = false)
    private Person source;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "target_id", nullable = false)
    private Person target;

    @Enumerated(EnumType.STRING)
    @Column(name = "relation_type", nullable = false, length = 20)
    private RelationType type;

    public RelationshipEdge() {}

    public RelationshipEdge(Person source, Person target, RelationType type) {
        this.source = source;
        this.target = target;
        this.type = type;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public Person getSource() { return source; }
    public void setSource(Person source) { this.source = source; }

    public Person getTarget() { return target; }
    public void setTarget(Person target) { this.target = target; }

    public RelationType getType() { return type; }
    public void setType(RelationType type) { this.type = type; }
}
