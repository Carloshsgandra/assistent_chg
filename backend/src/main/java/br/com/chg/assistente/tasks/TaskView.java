package br.com.chg.assistente.tasks;

/** Recortes da lista de tarefas. */
public enum TaskView {
	/** Abertas planejadas para hoje ou antes, ou com prazo hoje. */
	TODAY,
	/** Abertas com data futura. */
	UPCOMING,
	/** Abertas com prazo vencido. */
	OVERDUE,
	/** Abertas sem prazo nem data planejada. */
	NO_DATE,
	/** Todas as abertas. */
	OPEN,
	/** Concluídas recentemente (até 200). */
	DONE
}
