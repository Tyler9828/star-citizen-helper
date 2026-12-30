"""Tests for the ad, consent and legal page files (no token, no internet)."""

import unittest
from pathlib import Path

from app import server

WEB = Path(__file__).resolve().parent.parent / "web"


class AdFilesTests(unittest.TestCase):
    def test_static_routes_exist_with_types(self):
        expected = {
            "/config.js": "text/javascript; charset=utf-8",
            "/ads.js": "text/javascript; charset=utf-8",
            "/ads.txt": "text/plain; charset=utf-8",
            "/robots.txt": "text/plain; charset=utf-8",
            "/sitemap.xml": "application/xml; charset=utf-8",
            "/about.html": "text/html; charset=utf-8",
            "/privacy.html": "text/html; charset=utf-8",
        }
        for route, ctype in expected.items():
            self.assertIn(route, server.STATIC_FILES)
            filename, got = server.STATIC_FILES[route]
            self.assertEqual(got, ctype, route)
            self.assertTrue((WEB / filename).is_file(), route)

    def test_ads_txt_is_one_placeholder_line(self):
        lines = (WEB / "ads.txt").read_text(encoding="utf-8").strip().splitlines()
        self.assertEqual(lines, ["google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0"])

    def test_config_is_off_by_default(self):
        text = (WEB / "config.js").read_text(encoding="utf-8")
        self.assertIn('adsPublisherId: ""', text)
        self.assertIn('contactEmail: ""', text)
        self.assertIn("adsEnabled: true", text)

    def test_pages_have_no_adsense_code_before_consent(self):
        for name in ("index.html", "about.html", "privacy.html"):
            html = (WEB / name).read_text(encoding="utf-8").lower()
            self.assertNotIn("googlesyndication", html, name)
            self.assertNotIn("adsbygoogle", html, name)
            self.assertIn('/config.js', html, name)
            self.assertIn('/ads.js', html, name)

    def test_legal_pages_link_back(self):
        for name in ("about.html", "privacy.html"):
            html = (WEB / name).read_text(encoding="utf-8")
            self.assertIn('href="/"', html, name)
            self.assertIn('href="/privacy.html"', html, name)
            self.assertIn('href="/about.html#contact"', html, name)


if __name__ == "__main__":
    unittest.main()
