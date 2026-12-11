package br.com.chg.assistente.health;

import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface HealthSettingsRepository extends JpaRepository<HealthSettings, UUID> {
}
