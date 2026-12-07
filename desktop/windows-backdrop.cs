using System;
using System.Globalization;
using System.Runtime.InteropServices;

internal static class WindowsBackdrop
{
    private const int AccentPolicyAttribute = 19;
    private const int EnableBlurBehind = 3;

    [StructLayout(LayoutKind.Sequential)]
    private struct AccentPolicy
    {
        public int State;
        public int Flags;
        public int Color;
        public int Animation;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct CompositionAttribute
    {
        public int Attribute;
        public IntPtr Data;
        public UIntPtr Size;
    }

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);

    // The Windows 10 composition API predates the public desktop backdrop API.
    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowCompositionAttribute(IntPtr window, ref CompositionAttribute attribute);

    private static int Main(string[] args)
    {
        long handle;
        uint expectedProcess;
        uint owner;
        if (args.Length != 2 || !long.TryParse(args[0], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out handle)
            || !uint.TryParse(args[1], out expectedProcess)) return 1;

        var window = new IntPtr(handle);
        if (GetWindowThreadProcessId(window, out owner) == 0 || owner != expectedProcess) return 1;

        var policy = new AccentPolicy { State = EnableBlurBehind };
        int size = Marshal.SizeOf(typeof(AccentPolicy));
        IntPtr data = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(policy, data, false);
            var attribute = new CompositionAttribute { Attribute = AccentPolicyAttribute, Data = data, Size = (UIntPtr)size };
            return SetWindowCompositionAttribute(window, ref attribute) ? 0 : 1;
        }
        catch (EntryPointNotFoundException)
        {
            return 1;
        }
        finally
        {
            Marshal.FreeHGlobal(data);
        }
    }
}
