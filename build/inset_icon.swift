import AppKit

// usage: swift inset_icon.swift <src> <dst> <canvas> <margin>
let args = CommandLine.arguments
guard args.count >= 5 else {
    print("usage: inset_icon.swift <src> <dst> <canvas> <margin>")
    exit(2)
}
let src = args[1]
let dst = args[2]
let canvas = Double(args[3]) ?? 1024.0
let margin = Double(args[4]) ?? 100.0

guard let img = NSImage(contentsOfFile: src) else {
    print("cannot read \(src)")
    exit(1)
}

guard let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: Int(canvas),
    pixelsHigh: Int(canvas),
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: 0,
    bitsPerPixel: 0
) else {
    print("cannot create bitmap")
    exit(1)
}

NSGraphicsContext.saveGraphicsState()
let ctx = NSGraphicsContext(bitmapImageRep: rep)
NSGraphicsContext.current = ctx
ctx?.imageInterpolation = .high
NSColor.clear.set()
NSRect(x: 0, y: 0, width: canvas, height: canvas).fill(using: .copy)
img.draw(
    in: NSRect(x: margin, y: margin, width: canvas - margin * 2, height: canvas - margin * 2),
    from: NSRect(origin: .zero, size: img.size),
    operation: .sourceOver,
    fraction: 1.0,
    respectFlipped: false,
    hints: [.interpolation: NSImageInterpolation.high.rawValue]
)
NSGraphicsContext.restoreGraphicsState()

guard let png = rep.representation(using: .png, properties: [:]) else {
    print("cannot encode png")
    exit(1)
}
try png.write(to: URL(fileURLWithPath: dst))
print("wrote \(dst) canvas=\(Int(canvas)) margin=\(Int(margin))")
