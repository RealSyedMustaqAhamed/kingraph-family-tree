package com.genome.familytree.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Optional private passcode gate for online self-hosted deployments.
 * Enabled automatically whenever KINGRAPH_ACCESS_CODE (kingraph.access-code) is non-blank.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class AccessCodeFilter extends OncePerRequestFilter {

    public static final String PASSCODE_HEADER = "X-KinGraph-Passcode";

    private final String accessCode;

    public AccessCodeFilter(@Value("${kingraph.access-code:}") String accessCode) {
        this.accessCode = accessCode == null ? "" : accessCode.trim();
    }

    public boolean isEnabled() {
        return !accessCode.isEmpty();
    }

    public boolean matches(String candidate) {
        if (!isEnabled()) return true;
        if (candidate == null) return false;
        return MessageDigest.isEqual(
                accessCode.getBytes(StandardCharsets.UTF_8),
                candidate.trim().getBytes(StandardCharsets.UTF_8)
        );
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String path = request.getRequestURI();
        if (!isEnabled()
                || "OPTIONS".equalsIgnoreCase(request.getMethod())
                || !path.startsWith("/api/")
                || path.startsWith("/api/auth/")) {
            filterChain.doFilter(request, response);
            return;
        }

        String supplied = request.getHeader(PASSCODE_HEADER);
        if (!matches(supplied)) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType("application/json");
            response.getWriter().write("{\"error\":\"Private passcode required to access this family tree.\",\"authRequired\":true}");
            return;
        }

        filterChain.doFilter(request, response);
    }
}
