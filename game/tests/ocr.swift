import Foundation
import Vision
import AppKit

let args = CommandLine.arguments.dropFirst()
for path in args {
    guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        print("// cannot load \(path)"); continue
    }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US", "id-ID"]
    request.usesLanguageCorrection = false
    let handler = VNImageRequestHandler(cgImage: cg, options: [:])
    do {
        try handler.perform([request])
        guard let obs = request.results else { print("// no text in \(path)"); continue }
        print("=== \(URL(fileURLWithPath: path).lastPathComponent)")
        var items: [(CGFloat, CGFloat, String)] = []
        for o in obs {
            if let c = o.topCandidates(1).first {
                items.append((CGFloat(o.boundingBox.origin.y), CGFloat(o.boundingBox.origin.x), c.string))
            }
        }
        items.sort { $0.0 > $1.0 }
        for (y, x, s) in items { print(String(format: "[y=%.2f x=%.2f] %@", Float(y), Float(x), s)) }
    } catch { print("// error \(error)") }
}
