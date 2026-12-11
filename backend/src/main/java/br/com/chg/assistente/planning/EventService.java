package br.com.chg.assistente.planning;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.planning.EventResponses.EventResponse;
import br.com.chg.assistente.planning.EventResponses.Occurrence;
import br.com.chg.assistente.shared.domain.DateRange;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.tasks.TaskService;

@Service
public class EventService {

	public static final int MAX_RANGE_DAYS = 62;

	static final Comparator<Occurrence> DAY_ORDER = Comparator.comparing(Occurrence::date)
		.thenComparing(o -> !o.allDay())
		.thenComparing(Occurrence::startTime, Comparator.nullsFirst(Comparator.naturalOrder()))
		.thenComparing(Occurrence::title);

	private final EventRepository events;
	private final TaskService tasks;

	public EventService(EventRepository events, TaskService tasks) {
		this.events = events;
		this.tasks = tasks;
	}

	@Transactional(readOnly = true)
	public List<Occurrence> occurrences(UUID userId, LocalDate from, LocalDate to) {
		DateRange range = DateRange.of(from, to, MAX_RANGE_DAYS);
		List<Occurrence> result = new ArrayList<>();
		for (Event e : events.findCandidates(userId, range.from(), range.to())) {
			for (LocalDate d = range.from(); !d.isAfter(range.to()); d = d.plusDays(1)) {
				if (e.occursOn(d)) {
					result.add(Occurrence.of(e, d));
				}
			}
		}
		result.sort(DAY_ORDER);
		return result;
	}

	@Transactional(readOnly = true)
	public EventResponse get(UUID userId, UUID eventId) {
		return EventResponse.of(require(userId, eventId));
	}

	@Transactional
	public EventResponse create(UUID userId, EventRequest request) {
		validate(userId, request);
		return EventResponse.of(events.save(new Event(userId, request)));
	}

	@Transactional
	public EventResponse update(UUID userId, UUID eventId, EventRequest request) {
		validate(userId, request);
		Event event = require(userId, eventId);
		event.apply(request);
		events.flush();
		return EventResponse.of(event);
	}

	@Transactional
	public void delete(UUID userId, UUID eventId) {
		events.delete(require(userId, eventId));
	}

	/** Cancela uma única ocorrência de um evento recorrente. */
	@Transactional
	public EventResponse skipOccurrence(UUID userId, UUID eventId, LocalDate day) {
		Event event = require(userId, eventId);
		if (!event.isRecurring()) {
			throw ApiException.badRequest("NOT_RECURRING", "Este evento não se repete; exclua-o diretamente.");
		}
		if (!event.occursOn(day)) {
			throw ApiException.badRequest("NO_OCCURRENCE", "Não há ocorrência deste evento nesta data.");
		}
		event.skip(day);
		events.flush();
		return EventResponse.of(event);
	}

	@Transactional(readOnly = true)
	public List<EventResponse> all(UUID userId) {
		return events.findByUserId(userId).stream().map(EventResponse::of).toList();
	}

	private void validate(UUID userId, EventRequest r) {
		if ((r.startTime() == null) != (r.endTime() == null)) {
			throw ApiException.badRequest("INVALID_TIME", "Informe início e fim, ou nenhum (dia inteiro).");
		}
		if (r.startTime() != null && !r.endTime().isAfter(r.startTime())) {
			throw ApiException.badRequest("INVALID_TIME", "O fim deve ser depois do início.");
		}
		boolean recurring = r.repeatDays() != null && !r.repeatDays().isEmpty();
		if (recurring && r.repeatUntil() != null && r.repeatUntil().isBefore(r.date())) {
			throw ApiException.badRequest("INVALID_REPEAT_UNTIL", "O fim da repetição deve ser depois do início.");
		}
		if (r.kind() == EventKind.TIME_BLOCK && r.startTime() == null) {
			throw ApiException.badRequest("TIME_BLOCK_NEEDS_TIME", "Bloco de tempo precisa de horário de início e fim.");
		}
		if (r.taskId() != null) {
			tasks.requireExists(userId, r.taskId());
		}
	}

	private Event require(UUID userId, UUID eventId) {
		return events.findByIdAndUserId(eventId, userId)
			.orElseThrow(() -> ApiException.notFound("EVENT_NOT_FOUND", "Compromisso não encontrado."));
	}
}
