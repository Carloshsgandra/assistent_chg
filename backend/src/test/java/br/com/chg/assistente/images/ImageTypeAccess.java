package br.com.chg.assistente.images;

/** Expõe a detecção de tipo (package-private) para testes de outros pacotes. */
public final class ImageTypeAccess {

	private ImageTypeAccess() {
	}

	public static String detect(byte[] data) {
		return ImageService.detectType(data);
	}
}
