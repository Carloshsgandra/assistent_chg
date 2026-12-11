package br.com.chg.assistente.dashboard;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import br.com.chg.assistente.dashboard.DashboardResponse.Alert;

/**
 * Porta para que outros módulos (finanças, estudos, decisões…) contribuam com alertas do painel sem que o painel
 * dependa deles. Cada alerta deve ser objetivo, baseado em dado registrado e apontar para onde agir.
 */
public interface AlertSource {

	List<Alert> alerts(UUID userId, LocalDate today);
}
