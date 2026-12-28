package com.genome.familytree.repository;

import com.genome.familytree.domain.SavedProject;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SavedProjectRepository extends JpaRepository<SavedProject, UUID> {
    List<SavedProject> findAllByOrderByUpdatedAtDesc();
    List<SavedProject> findByAutoBackupTrueOrderByUpdatedAtDesc();
}
