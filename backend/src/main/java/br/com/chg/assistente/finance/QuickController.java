package br.com.chg.assistente.finance;

import java.util.UUID;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.finance.QuickDtos.QuickEntry;
import br.com.chg.assistente.finance.QuickDtos.QuickOverview;
import br.com.chg.assistente.finance.QuickDtos.QuickResult;
import jakarta.validation.Valid;

/** API do widget do iPhone, autenticada pela chave do atalho (sem sessão). */
@RestController
@RequestMapping("/api/quick")
class QuickController {

	private static final String KEY = "X-Atalho-Key";

	private final ShortcutKeyService keys;
	private final QuickEntryService entries;

	QuickController(ShortcutKeyService keys, QuickEntryService entries) {
		this.keys = keys;
		this.entries = entries;
	}

	@GetMapping("/overview")
	QuickOverview overview(@RequestHeader(name = KEY, required = false) String key) {
		return entries.overview(keys.authenticate(key));
	}

	@PostMapping("/entries")
	@ResponseStatus(HttpStatus.CREATED)
	QuickResult add(@RequestHeader(name = KEY, required = false) String key, @Valid @RequestBody QuickEntry entry) {
		UUID userId = keys.authenticate(key);
		try {
			return entries.add(userId, entry);
		}
		catch (DataIntegrityViolationException ex) {
			// Dois envios simultâneos com o mesmo requestId: o segundo devolve o que já foi gravado.
			if (entry.requestId() == null) {
				throw ex;
			}
			return entries.add(userId, entry);
		}
	}
}
