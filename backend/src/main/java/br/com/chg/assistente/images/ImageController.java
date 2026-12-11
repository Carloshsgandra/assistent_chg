package br.com.chg.assistente.images;

import java.time.Duration;
import java.util.UUID;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.shared.security.CurrentUser;

@RestController
@RequestMapping("/api/images")
public class ImageController {

	private final ImageService imageService;

	public ImageController(ImageService imageService) {
		this.imageService = imageService;
	}

	@GetMapping("/{id}")
	public ResponseEntity<byte[]> get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		StoredImage image = imageService.get(CurrentUser.id(jwt), id);
		// Imagens são imutáveis (trocar cria outra): cache privado longo é seguro.
		return ResponseEntity.ok()
			.contentType(MediaType.parseMediaType(image.getContentType()))
			.cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePrivate())
			.body(image.getData());
	}
}
