# A small box to type a message in, to be sent to a chat once it is free.
# Reads JSON on stdin: { "chat": "..." }. Prints the message as a JSON string, ASCII only,
# or nothing when the box is cancelled or left empty. Ctrl+Enter queues it; Esc cancels.

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
$data = [Console]::In.ReadToEnd() | ConvertFrom-Json

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Name Native -Namespace CrabQueue -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, int flags, System.UIntPtr extra);
'@

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True"
        ShowInTaskbar="False" Width="440" Height="212">
  <Border Margin="6" Padding="12,10" CornerRadius="10" Background="#FFF6EE" BorderBrush="#D97757" BorderThickness="2">
    <StackPanel>
      <TextBlock x:Name="Head" FontFamily="Segoe UI" FontSize="12" FontWeight="SemiBold" Foreground="#A8543A"
                 TextTrimming="CharacterEllipsis"/>
      <TextBox x:Name="Box" Height="84" Margin="0,6,0,8" Padding="6" AcceptsReturn="True" TextWrapping="Wrap"
               VerticalScrollBarVisibility="Auto" FontFamily="Segoe UI" FontSize="13"
               BorderBrush="#D97757" Background="#FFFFFF" Foreground="#2B1D18"/>
      <DockPanel LastChildFill="False">
        <TextBlock Text="Ctrl+Enter queues it. Esc cancels." DockPanel.Dock="Left" VerticalAlignment="Center"
                   FontFamily="Segoe UI" FontSize="11" Foreground="#8C8781"/>
        <Button x:Name="Go" Content="Queue it" DockPanel.Dock="Right" Padding="16,5" Cursor="Hand"
                Background="#D97757" Foreground="#FFFFFF" BorderBrush="#D97757" BorderThickness="1.5"
                FontFamily="Segoe UI" FontSize="13" FontWeight="SemiBold"/>
        <Button x:Name="Cancel" Content="Cancel" DockPanel.Dock="Right" Padding="12,5" Margin="0,0,8,0" Cursor="Hand"
                Background="#FFFFFF" Foreground="#8C8781" BorderBrush="#8C8781" BorderThickness="1.5"
                FontFamily="Segoe UI" FontSize="13"/>
      </DockPanel>
    </StackPanel>
  </Border>
</Window>
'@
$window = [System.Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
$box = $window.FindName('Box')
$window.FindName('Head').Text = 'Queue for ' + [string]$data.chat + ' - sent when it is free'

$area = [System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position).WorkingArea
$unit = [System.Windows.SystemParameters]::PrimaryScreenWidth / [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width
$window.Left = $area.Right * $unit - $window.Width - 8
$window.Top = $area.Bottom * $unit - $window.Height - 8

$script:text = ''
$send = { $script:text = $box.Text.Trim(); $window.Close() }
$window.FindName('Go').Add_Click($send)
$window.FindName('Cancel').Add_Click({ $window.Close() })
$window.Add_PreviewKeyDown({
  if ($_.Key -eq 'Escape') { $window.Close() }
  elseif ($_.Key -eq 'Return' -and ([System.Windows.Input.Keyboard]::Modifiers -band 'Control')) { $_.Handled = $true; & $send }
})
# Opened from the background, the box still needs the keyboard to be typed in.
$window.Add_Loaded({
  $h = (New-Object System.Windows.Interop.WindowInteropHelper $window).Handle
  [CrabQueue.Native]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [CrabQueue.Native]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][CrabQueue.Native]::SetForegroundWindow($h)
  [void]$window.Activate()
  [void]$box.Focus()
  # CRAB_TYPE fills the box and presses Queue, for testing.
  if ($env:CRAB_TYPE) { $box.Text = $env:CRAB_TYPE; & $send }
})
[void]$window.ShowDialog()

if ($script:text) {
  # ASCII only, so the console's old alphabet can't garble it.
  $json = ConvertTo-Json -Compress -InputObject $script:text
  $ascii = [regex]::Replace($json, '[^\u0000-\u007f]', { param($m) '\u' + ([int][char]$m.Value).ToString('x4') })
  [Console]::Out.WriteLine($ascii)
}
