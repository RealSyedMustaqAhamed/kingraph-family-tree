package com.genome.familytree.web;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AccessCodeFilter accessCodeFilter;

    public AuthController(AccessCodeFilter accessCodeFilter) {
        this.accessCodeFilter = accessCodeFilter;
    }

    @GetMapping("/status")
    public Map<String, Object> status(HttpServletRequest request) {
        boolean required = accessCodeFilter.isEnabled();
        boolean authenticated = !required || accessCodeFilter.matches(request.getHeader(AccessCodeFilter.PASSCODE_HEADER));
        return Map.of(
                "authRequired", required,
                "authenticated", authenticated
        );
    }

    @PostMapping("/verify")
    public ResponseEntity<Map<String, Object>> verify(@RequestBody(required = false) Map<String, String> body) {
        String code = body == null ? "" : body.getOrDefault("passcode", "");
        if (!accessCodeFilter.matches(code)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Invalid passcode.", "authRequired", true));
        }
        return ResponseEntity.ok(Map.of("authenticated", true));
    }
}
