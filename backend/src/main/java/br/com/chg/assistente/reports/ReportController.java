package br.com.chg.assistente.reports;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.reports.ReportDtos.FinanceReport;
import br.com.chg.assistente.reports.ReportDtos.Patterns;
import br.com.chg.assistente.reports.ReportDtos.Trends;
import br.com.chg.assistente.shared.security.CurrentUser;

@RestController
@RequestMapping("/api/reports")
class ReportController {

	private final ReportService service;

	ReportController(ReportService service) {
		this.service = service;
	}

	@GetMapping("/trends")
	Trends trends(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "12") int weeks) {
		return service.trends(CurrentUser.id(jwt), weeks);
	}

	@GetMapping("/finance")
	FinanceReport finance(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "6") int months) {
		return service.finance(CurrentUser.id(jwt), months);
	}

	@GetMapping("/patterns")
	Patterns patterns(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "90") int days) {
		return service.patterns(CurrentUser.id(jwt), days);
	}
}
