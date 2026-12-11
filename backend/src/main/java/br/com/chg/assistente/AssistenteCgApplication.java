package br.com.chg.assistente;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
public class AssistenteCgApplication {

	public static void main(String[] args) {
		SpringApplication.run(AssistenteCgApplication.class, args);
	}

}
