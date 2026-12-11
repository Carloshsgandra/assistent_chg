package br.com.chg.assistente.shared.domain;

/** Normalização de textos livres vindos da API. */
public final class Texts {

	private Texts() {
	}

	/** Remove espaços das pontas; texto vazio vira {@code null}. */
	public static String clean(String value) {
		if (value == null) {
			return null;
		}
		String trimmed = value.trim();
		return trimmed.isEmpty() ? null : trimmed;
	}
}
