package br.com.chg.assistente.goals;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.images.ImageTypeAccess;

class ImageTypeTest {

	@Test
	void detectsBySignature() {
		assertThat(ImageTypeAccess.detect(new byte[] { (byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0 })).isEqualTo("image/jpeg");
		assertThat(ImageTypeAccess.detect("RIFF0000WEBPVP8 ".getBytes())).isEqualTo("image/webp");
		assertThat(ImageTypeAccess.detect("GIF89a".getBytes())).isNull();
		assertThat(ImageTypeAccess.detect(new byte[0])).isNull();
	}
}
