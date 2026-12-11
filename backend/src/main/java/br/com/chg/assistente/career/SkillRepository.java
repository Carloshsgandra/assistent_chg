package br.com.chg.assistente.career;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface SkillRepository extends JpaRepository<Skill, UUID> {

	List<Skill> findByUserIdOrderByNameAsc(UUID userId);
	Optional<Skill> findByIdAndUserId(UUID id, UUID userId);
	boolean existsByUserIdAndNameIgnoreCase(UUID userId, String name);
	boolean existsByUserIdAndNameIgnoreCaseAndIdNot(UUID userId, String name, UUID id);
}
