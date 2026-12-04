// Read-only per-process observer. Never request trust or activate an app.
import AppKit
import ApplicationServices
import Foundation
let pid: pid_t = CommandLine.arguments.dropFirst().first.flatMap(Int32.init) ?? getpid()
func attribute(_ element: AXUIElement, _ key: String) -> Any? {
 var value: CFTypeRef?; let code = AXUIElementCopyAttributeValue(element, key as CFString, &value)
 return code == .success ? value : nil
}
func describe(_ element: AXUIElement) -> [String: Any] {
 var result: [String: Any] = [:]
 for key in [kAXRoleAttribute, kAXSubroleAttribute, kAXTitleAttribute, kAXFocusedAttribute] {
  if let value = attribute(element, key) { result[key] = String(describing: value) }
 }
 return result
}
var result: [String: Any] = ["wallISO": ISO8601DateFormatter().string(from: Date()), "observerPID": getpid(), "targetPID": pid, "accessibilityTrusted": AXIsProcessTrusted(), "activatesApplication": false]
if let front = NSWorkspace.shared.frontmostApplication { result["frontmost"] = ["pid": front.processIdentifier, "bundleID": front.bundleIdentifier ?? "", "name": front.localizedName ?? ""] }
if let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] {
 result["onScreenOwnedWindows"] = windows.filter { ($0[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid }
}
if AXIsProcessTrusted() {
 let target = AXUIElementCreateApplication(pid)
 if let windows = attribute(target, kAXWindowsAttribute) as? [AXUIElement] { result["axWindows"] = windows.map(describe) }
 if let focused = attribute(target, kAXFocusedUIElementAttribute) { result["axFocusedElement"] = describe(focused as! AXUIElement) }
 if let focused = attribute(target, kAXFocusedWindowAttribute) { result["axFocusedWindow"] = describe(focused as! AXUIElement) }
} else { result["nativeFocusAvailability"] = "UNAVAILABLE_EXISTING_AX_TRUST_FALSE_NO_PERMISSION_REQUEST" }
if JSONSerialization.isValidJSONObject(result), let data = try? JSONSerialization.data(withJSONObject: result, options: [.sortedKeys]), let text = String(data: data, encoding: .utf8) { print(text) }
