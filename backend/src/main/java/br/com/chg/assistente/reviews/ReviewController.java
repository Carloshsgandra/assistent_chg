package br.com.chg.assistente.reviews;

import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.reviews.ReviewDtos.Period;
import br.com.chg.assistente.reviews.ReviewDtos.Review;
import br.com.chg.assistente.shared.security.CurrentUser;

@RestController
@RequestMapping("/api/reviews")
public class ReviewController {

	private final ReviewService reviews;

	ReviewController(ReviewService reviews) {
		this.reviews = reviews;
	}

	/** date: qualquer dia do período (padrão: hoje). */
	@GetMapping
	public Review review(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "WEEK") Period period,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
		return reviews.review(CurrentUser.id(jwt), period, date);
	}
}
