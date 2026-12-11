package br.com.chg.assistente.images;

import java.util.Base64;
import java.util.Map;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(90)
class ImageDataExporter implements PersonalDataExporter {

	private final ImageRepository images;

	ImageDataExporter(ImageRepository images) {
		this.images = images;
	}

	@Override
	public String section() {
		return "images";
	}

	@Override
	public Object export(UUID userId) {
		return images.findByUserId(userId)
			.stream()
			.map(i -> Map.of("id", i.getId(), "contentType", i.getContentType(), "base64",
					Base64.getEncoder().encodeToString(i.getData())))
			.toList();
	}
}
