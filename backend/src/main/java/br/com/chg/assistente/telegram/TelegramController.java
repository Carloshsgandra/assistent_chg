package br.com.chg.assistente.telegram;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

import br.com.chg.assistente.shared.security.CurrentUser;
import br.com.chg.assistente.telegram.TelegramDtos.PairingResponse;
import br.com.chg.assistente.telegram.TelegramDtos.SettingsRequest;
import br.com.chg.assistente.telegram.TelegramDtos.Status;

@RestController
@RequestMapping("/api/telegram")
class TelegramController {

	private final TelegramService service;

	TelegramController(TelegramService service) {
		this.service = service;
	}

	@GetMapping("/status")
	Status status(@AuthenticationPrincipal Jwt jwt) {
		return service.status(CurrentUser.id(jwt));
	}

	@PostMapping("/pairing-code")
	@ResponseStatus(HttpStatus.CREATED)
	PairingResponse pairingCode(@AuthenticationPrincipal Jwt jwt) {
		return service.newPairingCode(CurrentUser.id(jwt));
	}

	@PutMapping("/settings")
	Status settings(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SettingsRequest request) {
		return service.updateSettings(CurrentUser.id(jwt), request);
	}

	@DeleteMapping("/link")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void unlink(@AuthenticationPrincipal Jwt jwt) {
		service.unlink(CurrentUser.id(jwt));
	}
}
