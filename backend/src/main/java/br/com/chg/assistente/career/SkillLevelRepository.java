package br.com.chg.assistente.career;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface SkillLevelRepository extends JpaRepository<SkillLevel, UUID> {

	List<SkillLevel> findBySkillIdInOrderByDayAscCreatedAtAsc(Collection<UUID> skillIds);
}
