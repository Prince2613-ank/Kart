/* global __ENV */
import { check, sleep } from "k6";
import http from "k6/http";

const BASE_URL = __ENV.API_URL || "http://host.docker.internal:4001";

export const options = {
  stages: [
    { duration: "5s", target: 50 },
    { duration: "10s", target: 200 },
    { duration: "10s", target: 300 },
    { duration: "5s", target: 0 },
  ],
  thresholds: {
    http_req_duration: ["p(95)<400"],
    http_req_failed: ["rate<0.01"],
  },
};

export default function () {
  const homeRes = http.get(`${BASE_URL}/api/v1/pages/home`, {
    tags: { name: "GET /api/v1/pages/home" },
  });
  check(homeRes, {
    "home 200": (r) => r.status === 200,
  });

  const searchRes = http.get(`${BASE_URL}/api/v1/search?q=iphone`, {
    tags: { name: "GET /api/v1/search" },
  });
  check(searchRes, {
    "search 200": (r) => r.status === 200,
  });

  const pdpRes = http.get(`${BASE_URL}/api/v1/products/apple-iphone-16`, {
    tags: { name: "GET /api/v1/products/:slug" },
  });
  check(pdpRes, {
    "pdp 200": (r) => r.status === 200,
  });

  const pinRes = http.get(`${BASE_URL}/api/v1/serviceability?pincode=560001`, {
    tags: { name: "GET /api/v1/serviceability" },
  });
  check(pinRes, {
    "pincode 200": (r) => r.status === 200,
  });

  sleep(0.2);
}
