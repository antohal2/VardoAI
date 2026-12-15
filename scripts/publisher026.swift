// Local macOS publisher. Keep this executable out of the distributed app.
import Foundation
import CryptoKit
import Security
import LocalAuthentication

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message+"\n").utf8))
    exit(1)
}
let args = CommandLine.arguments
guard args.count == 2, ["initialize","public","sign"].contains(args[1]) else {
    fail("Expected initialize, public or sign")
}
let item: [String:Any] = [
  kSecClass as String:kSecClassGenericPassword,
  kSecAttrService as String:"antohal2.VardoAI.publisher.ed25519.v1",
  kSecAttrAccount as String:"release-signing",
  kSecAttrSynchronizable as String:false
]
func lookup() throws -> Curve25519.Signing.PrivateKey {
    var query = item
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var ref: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary,&ref)
    guard status == errSecSuccess, let bytes = ref as? Data else { fail("Keychain lookup failed \(status)") }
    return try Curve25519.Signing.PrivateKey(rawRepresentation:bytes)
}
do {
    if args[1] == "initialize" {
        var attrs = item
        let fresh = Curve25519.Signing.PrivateKey()
        attrs[kSecAttrLabel as String] = "VardoAI · Ed25519 · Release signing"
        attrs[kSecValueData as String] = fresh.rawRepresentation
        attrs[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let status = SecItemAdd(attrs as CFDictionary,nil)
        guard status == errSecSuccess else { fail("Keychain insertion failed \(status). Existing keys are never replaced.") }
    }
    let key = try lookup()
    if args[1] != "sign" {
        var der = Data([0x30,0x2a,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x03,0x21,0x00])
        der.append(key.publicKey.rawRepresentation)
        print("-----BEGIN PUBLIC KEY-----\n"+der.base64EncodedString()+"\n-----END PUBLIC KEY-----")
    } else {
        let data = FileHandle.standardInput.readDataToEndOfFile()
        guard data.count <= 65536, let body = String(data:data,encoding:.utf8),
              body.hasPrefix("[\"antohal2/VardoAI/dmg/v1\",\"darwin\",\"arm64\",") ||
              body.hasPrefix("{\"schema\":\"antohal2/VardoAI/components/v1\",") else { fail("Unsupported payload") }
        // The helper must never act as a silent signing oracle for other local processes.
        let context = LAContext()
        let kind = body.hasPrefix("[") ? "DMG" : "компоненты"
        let fingerprint = SHA256.hash(data:data).prefix(8).map { String(format:"%02x",$0) }.joined()
        let done = DispatchSemaphore(value:0)
        context.evaluatePolicy(.deviceOwnerAuthentication,
           localizedReason:"Подписать \(kind) VardoAI · \(fingerprint)") { allowed,_ in
            if !allowed { fail("Signing cancelled") }
            done.signal()
        }
        guard done.wait(timeout:.now()+120) == .success else { fail("Confirmation timed out") }
        FileHandle.standardOutput.write(try key.signature(for:data))
    }
} catch { fail("Publisher key operation failed") }
