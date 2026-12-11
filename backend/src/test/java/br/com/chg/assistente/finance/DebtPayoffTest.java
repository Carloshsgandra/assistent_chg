package br.com.chg.assistente.finance;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;

class DebtPayoffTest {

	@Test
	void withoutInterestIsSimpleDivision() {
		var p = DebtService.payoff(new BigDecimal("1000"), null, new BigDecimal("300"));
		assertThat(p.months()).isEqualTo(4);
		assertThat(p.never()).isFalse();
	}

	@Test
	void interestExtendsThePayoff() {
		// 1000 a 5% a.m. pagando 100: ~15 meses (sem juros seriam 10)
		var p = DebtService.payoff(new BigDecimal("1000"), new BigDecimal("5"), new BigDecimal("100"));
		assertThat(p.months()).isEqualTo(15);
	}

	@Test
	void paymentBelowInterestNeverPaysOff() {
		var p = DebtService.payoff(new BigDecimal("10000"), new BigDecimal("10"), new BigDecimal("1000"));
		assertThat(p.never()).isTrue();
		assertThat(p.months()).isNull();
	}

	@Test
	void missingPaymentGivesNoEstimate() {
		var p = DebtService.payoff(new BigDecimal("500"), new BigDecimal("2"), null);
		assertThat(p.months()).isNull();
		assertThat(p.never()).isFalse();
		assertThat(DebtService.payoff(BigDecimal.ZERO, null, null).months()).isZero();
	}
}
