# The crab brings one motivational quote a day. Windows Task Scheduler runs this, so Claude
# does not have to be open. The window stays until it is dismissed.
#   -Now   show today's quote at once, even if it was already dismissed today.
param([switch]$Now)

$ErrorActionPreference = 'Stop'
$stamp = Join-Path $env:USERPROFILE '.claude\crab-quote-seen.txt'
$today = Get-Date -Format 'yyyy-MM-dd'

if (-not $Now) {
  # Not in the middle of the night, and only until today's quote has been dismissed.
  if ((Get-Date).Hour -lt 7) { return }
  if ((Test-Path $stamp) -and (Get-Content $stamp -TotalCount 1) -eq $today) { return }
}

$mutex = New-Object System.Threading.Mutex($false, 'Local\CrabCrewQuote')
try { $isMine = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $isMine = $true }
if (-not $isMine) { return }

$quotes = @(
  @('We suffer more often in imagination than in reality.', 'Seneca'),
  @('It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.', 'Seneca'),
  @('While we are postponing, life speeds by.', 'Seneca'),
  @('Waste no more time arguing about what a good man should be. Be one.', 'Marcus Aurelius'),
  @('First say to yourself what you would be; and then do what you have to do.', 'Epictetus'),
  @('No great thing is created suddenly.', 'Epictetus'),
  @('A journey of a thousand miles begins with a single step.', 'Laozi'),
  @('Drop by drop is the water pot filled.', 'The Dhammapada'),
  @('Fall seven times, stand up eight.', 'Japanese proverb'),
  @('Well done is better than well said.', 'Benjamin Franklin'),
  @('Little strokes fell great oaks.', 'Benjamin Franklin'),
  @('He that can have patience can have what he will.', 'Benjamin Franklin'),
  @('Diligence is the mother of good luck.', 'Benjamin Franklin'),
  @('If there is no struggle, there is no progress.', 'Frederick Douglass'),
  @('Nothing great was ever achieved without enthusiasm.', 'Ralph Waldo Emerson'),
  @('The only way to have a friend is to be one.', 'Ralph Waldo Emerson'),
  @('I am not afraid of storms, for I am learning how to sail my ship.', 'Louisa May Alcott'),
  @('Nothing in life is to be feared, it is only to be understood.', 'Marie Curie'),
  @('Genius is one percent inspiration and ninety-nine percent perspiration.', 'Thomas Edison'),
  @('Far and away the best prize that life offers is the chance to work hard at work worth doing.', 'Theodore Roosevelt'),
  @('Do what you can, with what you have, where you are.', 'Squire Bill Widener, quoted by Theodore Roosevelt'),
  @('In the fields of observation chance favors only the prepared mind.', 'Louis Pasteur'),
  @('Success is to be measured not so much by the position that one has reached in life as by the obstacles which he has overcome while trying to succeed.', 'Booker T. Washington'),
  @('I attribute my success to this: I never gave or took any excuse.', 'Florence Nightingale'),
  @('They can conquer who believe they can.', 'Virgil, translated by John Dryden'),
  @('Our doubts are traitors, and make us lose the good we oft might win by fearing to attempt.', 'William Shakespeare'),
  @('I am the master of my fate, I am the captain of my soul.', 'William Ernest Henley'),
  @('Seize the day, and put as little trust as you can in tomorrow.', 'Horace'),
  @('A man''s reach should exceed his grasp, or what''s a heaven for?', 'Robert Browning'),
  @('Perseverance is more prevailing than violence.', 'Plutarch')
)
# A new one each day, going round the list.
$pick = $quotes[[int]((Get-Date).Date - [datetime]'2026-01-01').TotalDays % $quotes.Count]

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -AssemblyName System.Windows.Forms

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True"
        ShowInTaskbar="False" ShowActivated="False" Width="560" SizeToContent="Height">
  <StackPanel Orientation="Horizontal">
    <Canvas x:Name="Crab" Width="96" Height="64" VerticalAlignment="Bottom" SnapsToDevicePixels="True"/>
    <Border Margin="6,0,0,6" Width="450" Padding="22,16" CornerRadius="12"
            Background="#FFF6EE" BorderBrush="#D97757" BorderThickness="2">
      <StackPanel>
        <DockPanel>
          <Button x:Name="Close" DockPanel.Dock="Right" Content="&#x2715;" Background="Transparent" BorderThickness="0"
                  Foreground="#8A6A58" Cursor="Hand" ToolTip="Dismiss"/>
          <TextBlock Text="Your quote for today" FontFamily="Segoe UI" FontSize="13" FontWeight="SemiBold" Foreground="#B9582F"/>
        </DockPanel>
        <TextBlock x:Name="Words" FontFamily="Georgia" FontSize="22" Foreground="#2B1D18" TextWrapping="Wrap" Margin="0,10,0,8"/>
        <TextBlock x:Name="Who" FontFamily="Segoe UI" FontSize="13" Foreground="#5E3B26" TextWrapping="Wrap"/>
        <Button x:Name="Done" Content="Dismiss" HorizontalAlignment="Right" Padding="20,7" Margin="0,12,0,0" Cursor="Hand"
                Background="#D97757" Foreground="#FFFFFF" BorderBrush="#D97757" FontFamily="Segoe UI" FontSize="14" FontWeight="SemiBold"/>
      </StackPanel>
    </Border>
  </StackPanel>
</Window>
'@
$window = [System.Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
$window.FindName('Words').Text = [string][char]0x201C + $pick[0] + [char]0x201D
$window.FindName('Who').Text = [string][char]0x2014 + ' ' + $pick[1]

# The crab, 4 pixels to a square: o body, k eye, y the sun it holds up.
$art = @(
  '                  y     ',
  '                 yyy    ',
  '    oo            y     ',
  '     o           o      ',
  '     oooooooooooooo     ',
  '     oookoooooookoo     ',
  '     oookoooooookoo     ',
  '     oooooooooooooo     ',
  '     oooooooooooooo     ',
  '      o  o    o  o      ',
  '      o  o    o  o      '
)
$canvas = $window.FindName('Crab')
[System.Windows.Media.RenderOptions]::SetEdgeMode($canvas, 'Aliased')
$canvas.Height = 4 * $art.Count
$colors = @{ 'o' = '#D97757'; 'k' = '#2B1D18'; 'y' = '#F2B134' }
for ($y = 0; $y -lt $art.Count; $y++) {
  for ($x = 0; $x -lt $art[$y].Length; $x++) {
    $c = [string]$art[$y][$x]
    if (-not $colors.ContainsKey($c)) { continue }
    $r = New-Object System.Windows.Shapes.Rectangle
    $r.Width = 4
    $r.Height = 4
    $r.Fill = $colors[$c]
    [System.Windows.Controls.Canvas]::SetLeft($r, 4 * $x)
    [System.Windows.Controls.Canvas]::SetTop($r, 4 * $y)
    [void]$canvas.Children.Add($r)
  }
}

$script:dismissed = $false
$dismiss = { $script:dismissed = $true; $window.Close() }
$window.FindName('Done').Add_Click($dismiss)
$window.FindName('Close').Add_Click($dismiss)

# The bottom right corner of the screen the mouse is on.
$area = [System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position).WorkingArea
$unit = [System.Windows.SystemParameters]::PrimaryScreenWidth / [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width
$window.Add_SizeChanged({
  $window.Left = $area.Right * $unit - $window.ActualWidth - 8
  $window.Top = $area.Bottom * $unit - $window.ActualHeight - 8
})

# CRAB_SHOT saves a picture of the window, for checking the drawing.
if ($env:CRAB_SHOT) {
  $timer = New-Object System.Windows.Threading.DispatcherTimer
  $timer.Interval = [TimeSpan]::FromSeconds(1)
  $timer.Add_Tick({
    $timer.Stop()
    $shot = New-Object System.Windows.Media.Imaging.RenderTargetBitmap([int]$window.ActualWidth, [int]$window.ActualHeight, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
    $shot.Render($window.Content)
    $png = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
    $png.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($shot))
    $file = [System.IO.File]::Create($env:CRAB_SHOT)
    $png.Save($file)
    $file.Close()
    $window.Close()
  })
  $timer.Start()
}

[void]$window.ShowDialog()
if ($script:dismissed) {
  New-Item -ItemType Directory -Force (Split-Path $stamp) | Out-Null
  Set-Content -Path $stamp -Value $today
}
$mutex.ReleaseMutex()
