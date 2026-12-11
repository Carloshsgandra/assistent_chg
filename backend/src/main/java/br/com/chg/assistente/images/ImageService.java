package br.com.chg.assistente.images;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import br.com.chg.assistente.shared.web.ApiException;

@Service
public class ImageService {

	public static final int MAX_BYTES = 5 * 1024 * 1024;

	private final ImageRepository images;
	private final Clock clock;

	public ImageService(ImageRepository images, Clock clock) {
		this.images = images;
		this.clock = clock;
	}

	/** Valida o conteúdo real (assinatura do arquivo), não a extensão nem o Content-Type enviado. */
	@Transactional
	public StoredImage store(UUID userId, MultipartFile file) {
		if (file == null || file.isEmpty()) {
			throw ApiException.badRequest("IMAGE_REQUIRED", "Selecione uma imagem.");
		}
		if (file.getSize() > MAX_BYTES) {
			throw ApiException.badRequest("IMAGE_TOO_LARGE", "Imagem acima de 5 MB.");
		}
		byte[] data;
		try {
			data = file.getBytes();
		}
		catch (IOException ex) {
			throw ApiException.badRequest("IMAGE_UNREADABLE", "Não foi possível ler a imagem.");
		}
		String type = detectType(data);
		if (type == null) {
			throw ApiException.badRequest("IMAGE_TYPE", "Formato não suportado. Use JPEG, PNG ou WebP.");
		}
		return images.save(new StoredImage(userId, type, data, Instant.now(clock)));
	}

	@Transactional(readOnly = true)
	public StoredImage get(UUID userId, UUID imageId) {
		return images.findByIdAndUserId(imageId, userId)
			.orElseThrow(() -> ApiException.notFound("IMAGE_NOT_FOUND", "Imagem não encontrada."));
	}

	@Transactional
	public void delete(UUID userId, UUID imageId) {
		images.findByIdAndUserId(imageId, userId).ifPresent(images::delete);
	}

	static String detectType(byte[] d) {
		if (d.length >= 3 && (d[0] & 0xFF) == 0xFF && (d[1] & 0xFF) == 0xD8 && (d[2] & 0xFF) == 0xFF) {
			return "image/jpeg";
		}
		if (d.length >= 8 && (d[0] & 0xFF) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G' && d[4] == 0x0D
				&& d[5] == 0x0A && d[6] == 0x1A && d[7] == 0x0A) {
			return "image/png";
		}
		if (d.length >= 12 && d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F' && d[8] == 'W' && d[9] == 'E'
				&& d[10] == 'B' && d[11] == 'P') {
			return "image/webp";
		}
		return null;
	}
}
