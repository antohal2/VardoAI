#!/usr/bin/env python3
"""Synthetic negative tests for identity-only normalization; not Codex runtime proof."""
import copy
import unittest
import identity_derivative as d

LOCK = '''version = 4

[[package]]
name = "internal"
version = "0.0.0"
dependencies = ["external"]

[[package]]
name = "external"
version = "1.2.3"
source = "registry+https://example.invalid/index"
checksum = "unchanged"
dependencies = ["internal"]
'''

class IdentityTests(unittest.TestCase):
    def test_only_workspace_identity_changes(self):
        output = d.normalize_lock(LOCK, {"internal": "0.173.0"})
        self.assertEqual(output, LOCK.replace('version = "0.0.0"', 'version = "0.173.0"'))
        result = d.verify_graph(LOCK, output, {"internal": "0.173.0"})
        self.assertEqual(result['external_packages_unchanged'], 1)
        self.assertEqual(result['dependency_edges_unchanged'], 2)

    def test_rejects_external_changes_and_added_edges(self):
        good = LOCK.replace('version = "0.0.0"', 'version = "0.173.0"')
        mutations = [good.replace('1.2.3', '1.2.4'), good.replace('unchanged', 'changed'),
                     good.replace('example.invalid', 'different.invalid'),
                     good.replace('["external"]', '["external", "internal"]')]
        for bad in mutations:
            with self.subTest(bad=bad):
                with self.assertRaises((ValueError, AssertionError)):
                    d.verify_graph(LOCK, bad, {"internal": "0.173.0"})

    def test_rejects_non_workspace_sourceless_packages(self):
        with self.assertRaises((ValueError, AssertionError)):
            d.normalize_lock(LOCK, {"different": "0.173.0"})

if __name__ == '__main__':
    unittest.main()
