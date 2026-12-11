package br.com.chg.assistente.finance;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

import br.com.chg.assistente.finance.ImportDtos.ImportRequest;
import br.com.chg.assistente.finance.ImportDtos.ImportResult;
import br.com.chg.assistente.finance.ImportDtos.Preview;
import br.com.chg.assistente.finance.ImportDtos.PreviewRequest;
import br.com.chg.assistente.shared.security.CurrentUser;

@RestController
@RequestMapping("/api/finance/import")
class FinanceImportController {

	private final CsvImportService service;

	FinanceImportController(CsvImportService service) {
		this.service = service;
	}

	/** Só lê o arquivo e mostra como ficaria; nada é gravado. */
	@PostMapping("/preview")
	Preview preview(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody PreviewRequest request) {
		return service.preview(CurrentUser.id(jwt), request);
	}

	@PostMapping
	ImportResult importRows(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ImportRequest request) {
		return service.importRows(CurrentUser.id(jwt), request);
	}
}
