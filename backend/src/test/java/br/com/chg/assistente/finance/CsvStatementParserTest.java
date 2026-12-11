package br.com.chg.assistente.finance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;

import org.junit.jupiter.api.Test;

class CsvStatementParserTest {

	@Test
	void readsBrazilianBankStatementWithSemicolonAndCommaDecimals() {
		var r = CsvStatementParser.parse("""
				﻿Data Lançamento;Histórico;Descrição;Valor;Saldo
				01/12/2026;Pix enviado;"Mercado; Central";-1.234,56;100,00
				02/12/2026;Salário;Empresa X;R$ 5.000,00;5.100,00
				03/12/2026;Estorno;Loja;(12,30);0
				31/02/2026;Erro;Data ruim;10,00;0
				""", CsvStatementParser.Mapping.AUTO);
		assertThat(r.delimiter()).isEqualTo(';');
		assertThat(r.mapping().dateColumn()).isZero();
		assertThat(r.mapping().amountColumn()).isEqualTo(3); // ignora "Saldo"
		assertThat(r.rows()).hasSize(4);
		assertThat(r.rows().get(0).description()).isEqualTo("Mercado; Central");
		assertThat(r.rows().get(0).amount()).isEqualByComparingTo("-1234.56");
		assertThat(r.rows().get(1).amount()).isEqualByComparingTo("5000.00");
		assertThat(r.rows().get(2).amount()).isEqualByComparingTo("-12.30");
		assertThat(r.rows().get(3).error()).contains("Data não reconhecida");
	}

	@Test
	void readsCardExportWithIsoDatesAndDotDecimals() {
		var r = CsvStatementParser.parse("""
				date,title,amount
				2026-12-05,Padaria,15.90
				2026-12-06,"Assinatura \"\"Plus\"\"","1,234.00"
				""", CsvStatementParser.Mapping.AUTO);
		assertThat(r.delimiter()).isEqualTo(',');
		assertThat(r.rows().get(0).date()).isEqualTo(LocalDate.of(2026, 12, 5));
		assertThat(r.rows().get(0).amount()).isEqualByComparingTo(new BigDecimal("15.90"));
		assertThat(r.rows().get(1).description()).isEqualTo("Assinatura \"Plus\"");
		assertThat(r.rows().get(1).amount()).isEqualByComparingTo("1234.00");
	}

	@Test
	void parsesAmountsAndRejectsGarbage() {
		assertThat(CsvStatementParser.parseAmount("1.234.567")).isEqualByComparingTo("1234567");
		assertThat(CsvStatementParser.parseAmount("50,00-")).isEqualByComparingTo("-50");
		assertThat(CsvStatementParser.parseAmount("+7")).isEqualByComparingTo("7");
		assertThat(CsvStatementParser.parseAmount("abc")).isNull();
		assertThat(CsvStatementParser.parseDate("05/12/26")).isEqualTo(LocalDate.of(2026, 12, 5));
	}

	@Test
	void explainsWhenColumnsCannotBeFound() {
		assertThatThrownBy(() -> CsvStatementParser.parse("a;b;c\n1;2;3", CsvStatementParser.Mapping.AUTO))
			.hasMessageContaining("Escolha-as manualmente");
		var manual = CsvStatementParser.parse("a;b;c\n01/12/2026;Café;-5,00",
				new CsvStatementParser.Mapping(0, 1, 2));
		assertThat(manual.rows().get(0).amount()).isEqualByComparingTo("-5");
	}
}
