package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Lê extratos CSV de bancos/cartões. Detecta separador (; , tab), cabeçalho, colunas de data, descrição e valor,
 * formatos de data (dd/MM/aaaa, aaaa-MM-dd, dd/MM/aa) e de número (1.234,56 ou 1234.56, com R$ e parênteses).
 * Não acessa banco nem rede: só transforma texto em linhas.
 */
final class CsvStatementParser {

	static final int MAX_ROWS = 2000;

	// STRICT: 31/02 é erro, não 28/02.
	private static final List<DateTimeFormatter> DATE_FORMATS = java.util.stream.Stream
		.of("dd/MM/uuuu", "uuuu-MM-dd", "dd/MM/uu", "dd-MM-uuuu", "dd.MM.uuuu")
		.map(p -> DateTimeFormatter.ofPattern(p).withResolverStyle(java.time.format.ResolverStyle.STRICT))
		.toList();

	private CsvStatementParser() {
	}

	/** Coluna -1 = detectar automaticamente. */
	record Mapping(int dateColumn, int descriptionColumn, int amountColumn) {
		static final Mapping AUTO = new Mapping(-1, -1, -1);
	}

	record Row(int line, LocalDate date, String description, BigDecimal amount, String error) {
	}

	record Result(char delimiter, List<String> headers, Mapping mapping, List<Row> rows, boolean truncated) {
	}

	static Result parse(String content, Mapping requested) {
		String text = content.startsWith("﻿") ? content.substring(1) : content;
		List<String> lines = text.lines().filter(l -> !l.isBlank()).toList();
		if (lines.isEmpty()) {
			throw new IllegalArgumentException("O arquivo está vazio.");
		}
		char delimiter = detectDelimiter(lines.get(0));
		List<String> headers = split(lines.get(0), delimiter);
		Mapping mapping = resolve(headers, requested);
		List<Row> rows = new ArrayList<>();
		boolean truncated = false;
		for (int i = 1; i < lines.size(); i++) {
			if (rows.size() >= MAX_ROWS) {
				truncated = true;
				break;
			}
			List<String> cells = split(lines.get(i), delimiter);
			rows.add(row(i + 1, cells, mapping));
		}
		return new Result(delimiter, headers, mapping, rows, truncated);
	}

	private static Row row(int line, List<String> cells, Mapping m) {
		int needed = Math.max(m.dateColumn(), Math.max(m.descriptionColumn(), m.amountColumn()));
		if (cells.size() <= needed) {
			return new Row(line, null, null, null, "Linha com colunas faltando.");
		}
		LocalDate date = parseDate(cells.get(m.dateColumn()));
		BigDecimal amount = parseAmount(cells.get(m.amountColumn()));
		String description = cells.get(m.descriptionColumn()).strip();
		if (date == null) {
			return new Row(line, null, description, amount, "Data não reconhecida: " + cells.get(m.dateColumn()));
		}
		if (amount == null) {
			return new Row(line, date, description, null, "Valor não reconhecido: " + cells.get(m.amountColumn()));
		}
		if (amount.signum() == 0) {
			return new Row(line, date, description, amount, "Valor zero.");
		}
		if (description.isEmpty()) {
			description = "(sem descrição)";
		}
		if (description.length() > 160) {
			description = description.substring(0, 160);
		}
		return new Row(line, date, description, amount, null);
	}

	static char detectDelimiter(String header) {
		char best = ',';
		long bestCount = -1;
		for (char c : new char[] { ';', ',', '\t' }) {
			long count = header.chars().filter(ch -> ch == c).count();
			if (count > bestCount) {
				best = c;
				bestCount = count;
			}
		}
		return best;
	}

	/** Divide uma linha respeitando aspas duplas ("a;b" e "" como aspas escapadas). */
	static List<String> split(String line, char delimiter) {
		List<String> out = new ArrayList<>();
		StringBuilder cur = new StringBuilder();
		boolean quoted = false;
		for (int i = 0; i < line.length(); i++) {
			char c = line.charAt(i);
			if (c == '"') {
				if (quoted && i + 1 < line.length() && line.charAt(i + 1) == '"') {
					cur.append('"');
					i++;
				}
				else {
					quoted = !quoted;
				}
			}
			else if (c == delimiter && !quoted) {
				out.add(cur.toString().strip());
				cur.setLength(0);
			}
			else {
				cur.append(c);
			}
		}
		out.add(cur.toString().strip());
		return out;
	}

	private static Mapping resolve(List<String> headers, Mapping requested) {
		int date = requested.dateColumn() >= 0 ? requested.dateColumn() : find(headers, "data", "date", "dt");
		int amount = requested.amountColumn() >= 0 ? requested.amountColumn()
				: find(headers, "valor", "amount", "value", "quantia", "montante");
		int description = requested.descriptionColumn() >= 0 ? requested.descriptionColumn()
				: find(headers, "descricao", "description", "historico", "title", "titulo", "lancamento", "memo",
						"estabelecimento", "identificador");
		if (date < 0 || amount < 0 || description < 0) {
			throw new IllegalArgumentException(
					"Não encontrei as colunas de data, descrição e valor no cabeçalho. Escolha-as manualmente.");
		}
		for (int c : new int[] { date, amount, description }) {
			if (c >= headers.size()) {
				throw new IllegalArgumentException("Coluna inexistente no arquivo: " + (c + 1) + ".");
			}
		}
		return new Mapping(date, description, amount);
	}

	/** Primeiro cabeçalho que contém um dos nomes, na ordem de preferência dos nomes. */
	private static int find(List<String> headers, String... names) {
		for (String name : names) {
			for (int i = 0; i < headers.size(); i++) {
				String h = normalize(headers.get(i));
				if (h.equals(name) || h.startsWith(name + " ") || h.contains(name)) {
					// "saldo" nunca é o valor do lançamento
					if (!h.contains("saldo")) {
						return i;
					}
				}
			}
		}
		return -1;
	}

	private static String normalize(String s) {
		return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).strip();
	}

	static LocalDate parseDate(String raw) {
		String s = raw.strip();
		if (s.length() > 10 && s.charAt(4) == '-') {
			s = s.substring(0, 10); // 2026-12-01T10:00:00
		}
		for (DateTimeFormatter f : DATE_FORMATS) {
			try {
				return LocalDate.parse(s, f);
			}
			catch (DateTimeParseException ignored) {
				// próximo formato
			}
		}
		return null;
	}

	static BigDecimal parseAmount(String raw) {
		String s = raw.replace("R$", "").replace(" ", "").replace(" ", "").strip();
		boolean negative = false;
		if (s.startsWith("(") && s.endsWith(")")) {
			negative = true;
			s = s.substring(1, s.length() - 1);
		}
		if (s.endsWith("-")) {
			negative = true;
			s = s.substring(0, s.length() - 1);
		}
		if (s.startsWith("-")) {
			negative = !negative;
			s = s.substring(1);
		}
		else if (s.startsWith("+")) {
			s = s.substring(1);
		}
		if (s.isEmpty() || !s.matches("[0-9.,]+")) {
			return null;
		}
		int comma = s.lastIndexOf(',');
		int dot = s.lastIndexOf('.');
		if (comma > dot) {
			s = s.replace(".", "").replace(',', '.');
		}
		else if (dot > comma && comma >= 0) {
			s = s.replace(",", "");
		}
		else if (dot >= 0 && s.indexOf('.') != dot) {
			s = s.replace(".", ""); // 1.234.567 sem decimais
		}
		try {
			BigDecimal v = new BigDecimal(s).setScale(2, java.math.RoundingMode.HALF_UP);
			return negative ? v.negate() : v;
		}
		catch (NumberFormatException ex) {
			return null;
		}
	}
}
