package com.genome.familytree.repository;

import com.genome.familytree.domain.RelationType;
import com.genome.familytree.domain.RelationshipEdge;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface RelationshipEdgeRepository extends JpaRepository<RelationshipEdge, UUID> {

    boolean existsBySourceIdAndTargetIdAndType(UUID sourceId, UUID targetId, RelationType type);

    @Query("SELECT e FROM RelationshipEdge e WHERE e.source.id = :personId OR e.target.id = :personId")
    List<RelationshipEdge> findAllInvolving(@Param("personId") UUID personId);

    @Modifying
    @Query("DELETE FROM RelationshipEdge e WHERE e.source.id = :personId OR e.target.id = :personId")
    void deleteAllInvolving(@Param("personId") UUID personId);
}
