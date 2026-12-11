package br.com.chg.assistente.planning;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;

import br.com.chg.assistente.shared.domain.LifeArea;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Weekdays;

/**
 * Compromisso da agenda. Datas e horas são "de parede" no fuso do usuário. Recorrência semanal por dias da
 * semana (máscara de bits), com exceções para ocorrências canceladas.
 */
@Entity
@Table(name = "events")
public class Event extends OwnedEntity {

	@Column(nullable = false, length = 160)
	private String title;

	private String notes;

	@Column(length = 200)
	private String location;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 24)
	private LifeArea category;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private EventKind kind;

	@Column(name = "start_date", nullable = false)
	private LocalDate startDate;

	@Column(name = "start_time")
	private LocalTime startTime;

	@Column(name = "end_time")
	private LocalTime endTime;

	@Column(name = "repeat_days", nullable = false)
	private int repeatDays;

	@Column(name = "repeat_until")
	private LocalDate repeatUntil;

	@Column(name = "task_id")
	private UUID taskId;

	@ElementCollection(fetch = FetchType.EAGER)
	@CollectionTable(name = "event_exceptions", joinColumns = @JoinColumn(name = "event_id"))
	@Column(name = "day")
	private Set<LocalDate> exceptions = new HashSet<>();

	protected Event() {
	}

	Event(UUID userId, EventRequest request) {
		super(userId);
		apply(request);
	}

	void apply(EventRequest r) {
		this.title = r.title().trim();
		this.notes = r.notes() == null || r.notes().isBlank() ? null : r.notes().trim();
		this.location = r.location() == null || r.location().isBlank() ? null : r.location().trim();
		this.category = r.category();
		this.kind = r.kind();
		this.startDate = r.date();
		this.startTime = r.startTime();
		this.endTime = r.endTime();
		this.repeatDays = Weekdays.toMask(r.repeatDays());
		this.repeatUntil = repeatDays == 0 ? null : r.repeatUntil();
		this.taskId = r.taskId();
	}

	public boolean isRecurring() {
		return repeatDays != 0;
	}

	public boolean isAllDay() {
		return startTime == null;
	}

	/** Esta série/evento ocorre na data informada? */
	public boolean occursOn(LocalDate day) {
		if (day.isBefore(startDate) || exceptions.contains(day)) {
			return false;
		}
		if (!isRecurring()) {
			return day.equals(startDate);
		}
		if (repeatUntil != null && day.isAfter(repeatUntil)) {
			return false;
		}
		return Weekdays.contains(repeatDays, day.getDayOfWeek());
	}

	void skip(LocalDate day) {
		exceptions.add(day);
	}

	public int durationMinutes() {
		return isAllDay() ? 0 : (int) java.time.Duration.between(startTime, endTime).toMinutes();
	}

	public String getTitle() {
		return title;
	}

	public String getNotes() {
		return notes;
	}

	public String getLocation() {
		return location;
	}

	public LifeArea getCategory() {
		return category;
	}

	public EventKind getKind() {
		return kind;
	}

	public LocalDate getStartDate() {
		return startDate;
	}

	public LocalTime getStartTime() {
		return startTime;
	}

	public LocalTime getEndTime() {
		return endTime;
	}

	public int getRepeatDays() {
		return repeatDays;
	}

	public LocalDate getRepeatUntil() {
		return repeatUntil;
	}

	public UUID getTaskId() {
		return taskId;
	}

	public Set<LocalDate> getExceptions() {
		return Set.copyOf(exceptions);
	}
}
