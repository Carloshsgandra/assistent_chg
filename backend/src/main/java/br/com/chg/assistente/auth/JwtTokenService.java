package br.com.chg.assistente.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;

import br.com.chg.assistente.shared.config.SecurityProperties;
import br.com.chg.assistente.users.User;

/** Emite access tokens JWT de curta duração (HS256). */
@Service
public class JwtTokenService {

	private final JwtEncoder encoder;
	private final Clock clock;
	private final String issuer;
	private final Duration ttl;

	public JwtTokenService(JwtEncoder encoder, Clock clock, SecurityProperties properties) {
		this.encoder = encoder;
		this.clock = clock;
		this.issuer = properties.jwt().issuer();
		this.ttl = properties.jwt().accessTokenTtl();
	}

	public String issue(User user) {
		Instant now = Instant.now(clock);
		JwtClaimsSet claims = JwtClaimsSet.builder()
			.issuer(issuer)
			.issuedAt(now)
			.expiresAt(now.plus(ttl))
			.subject(user.getId().toString())
			.build();
		return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
			.getTokenValue();
	}

	public long ttlSeconds() {
		return ttl.toSeconds();
	}
}
