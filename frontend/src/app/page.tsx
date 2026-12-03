"use client";

import React, { useEffect, useState } from "react";
import { PublicHomepage } from "@/components/PublicHomepage";
import { apiRequest, getAuthToken } from "@/lib/api";

export default function HomePage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    apiRequest<{ authenticated: boolean }>("/api/auth/me")
      .then((res) => {
        if (res.authenticated) setIsAuthenticated(true);
      })
      .catch(() => {});
  }, []);

  return <PublicHomepage isAuthenticated={isAuthenticated} />;
}
