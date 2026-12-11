package br.com.chg.assistente.journal;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.journal.JournalDtos.EntryKind;
import br.com.chg.assistente.journal.JournalDtos.EntryRequest;
import br.com.chg.assistente.journal.JournalDtos.EntryResponse;
import br.com.chg.assistente.journal.JournalDtos.Insights;
import br.com.chg.assistente.shared.security.CurrentUser;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/journal")
public class JournalController {

	private final JournalService journal;

	JournalController(JournalService journal) {
		this.journal = journal;
	}

	@GetMapping("/entries")
	public List<EntryResponse> list(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
			@RequestParam(required = false) EntryKind kind, @RequestParam(required = false) String q) {
		return journal.list(CurrentUser.id(jwt), from, to, kind, q);
	}

	@GetMapping("/insights")
	public Insights insights(@AuthenticationPrincipal Jwt jwt) {
		return journal.insights(CurrentUser.id(jwt));
	}

	@PostMapping("/entries")
	@ResponseStatus(HttpStatus.CREATED)
	public EntryResponse create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody EntryRequest request) {
		return journal.create(CurrentUser.id(jwt), request);
	}

	@PutMapping("/entries/{id}")
	public EntryResponse update(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody EntryRequest request) {
		return journal.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/entries/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		journal.delete(CurrentUser.id(jwt), id);
	}

}
