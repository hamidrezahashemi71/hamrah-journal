# The mentor's tip, drawn as the journal draws it: a small window in the screen's lower corner (MENTOR-1B, SMB7 item 2;
# the owner's ruling R1, 2026-11-03). Started by server/tips/window.ts; the words and the colours arrive in environment
# variables, never in the command (D-397). Writes USEFUL or NOT_NOW on stdout when one is pressed, nothing when it
# times out or is closed.
#
# - A notice of the journal (EXEC-CANCEL-1, D-1090: a refused cancel) is the same window: its lines in HAMRAH_TIP_LINES,
#   one per line, each in its own direction (HAMRAH_TIP_LINE_DIRS), in place of a tip's text; a mark before the first in
#   HAMRAH_TIP_MARK's colour; no answer row when both answer words are empty; no countdown at 0 seconds - it stays until x.
# - DESK-NOTIFY-1 (D-1095): a notice may carry one press, HAMRAH_TIP_OPEN with its words HAMRAH_TIP_OPEN_WORD, which opens
#   that journal page in the default browser - only a loopback journal's #/accounts/ page, checked here again (the server
#   checks it first); and HAMRAH_TIP_SOUND, the journal's own chime (server/tips/chime.ts), played once as it appears. A
#   sound that cannot play leaves the window as it is. A notice with HAMRAH_TIP_SECONDS above 0 counts down as a tip does.
#
# - Never takes the focus: shown with ShowActivated off and WS_EX_NOACTIVATE, so a key typed into MetaTrader lands there.
# - Calm: a 200 ms fade and a small rise in, the same fade out (--motion); none when Windows' animations are off. It
#   stays HAMRAH_TIP_SECONDS, and the clock stops while the pointer is over it.
# - ASCII only: Windows PowerShell 5.1 reads a file with no byte-order mark in the ANSI code page.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -Namespace HamrahTip -Name Native -MemberDefinition @'
[DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
[DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
'@

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True" ShowInTaskbar="False"
        ShowActivated="False" ResizeMode="NoResize" SizeToContent="Height" Width="340" Opacity="0"
        WindowStartupLocation="Manual" Left="-10000" Top="-10000" UseLayoutRounding="True" FontFamily="Vazirmatn, Segoe UI">
  <Window.Resources>
    <Style TargetType="Button">
      <Setter Property="Focusable" Value="False"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="Chrome" Background="Transparent" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="1"
                    CornerRadius="2" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="Chrome" Property="Background" Value="{Binding Tag, RelativeSource={RelativeSource TemplatedParent}}"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>
  <Border x:Name="Card" BorderThickness="1" CornerRadius="4" Padding="16,12,16,12">
    <Border.RenderTransform><TranslateTransform x:Name="Shift" Y="8"/></Border.RenderTransform>
    <StackPanel>
      <DockPanel>
        <Button x:Name="Close" DockPanel.Dock="Right" BorderThickness="0" Padding="6,0,6,2" Margin="8,0,0,0" VerticalAlignment="Top" Content="&#x2715;"/>
        <StackPanel x:Name="Body">
          <TextBlock x:Name="Words" TextWrapping="Wrap" FontSize="15" LineHeight="25"/>
        </StackPanel>
      </DockPanel>
      <DockPanel Margin="0,10,0,0">
        <StackPanel x:Name="Answers" DockPanel.Dock="Right" Orientation="Horizontal">
          <Button x:Name="Open" Padding="8,2,8,3"/>
          <Button x:Name="Useful" Padding="8,2,8,3"/>
          <Button x:Name="NotNow" Padding="8,2,8,3" Margin="6,0,0,0"/>
        </StackPanel>
        <TextBlock x:Name="Mentor" FontSize="11" VerticalAlignment="Center" TextTrimming="CharacterEllipsis"/>
      </DockPanel>
    </StackPanel>
  </Border>
</Window>
'@

$window = [Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
function Part([string]$name) { $window.FindName($name) }
function Brush([string]$hex) { (New-Object System.Windows.Media.BrushConverter).ConvertFromString($hex) }

$rtl = $env:HAMRAH_TIP_RTL -eq '1'
$seconds = [double]$env:HAMRAH_TIP_SECONDS
$window.FlowDirection = if ($rtl) { 'RightToLeft' } else { 'LeftToRight' }
$card = Part 'Card'
$card.Background = Brush $env:HAMRAH_TIP_GROUND
$card.BorderBrush = Brush $env:HAMRAH_TIP_EDGE
# Each text in its own direction, as dir="auto" reads it (UX rule 5); a mentor's name keeps the start of its line.
function Direction([string]$dir) { if ($dir -eq 'rtl') { 'RightToLeft' } elseif ($dir -eq 'ltr') { 'LeftToRight' } else { $window.FlowDirection } }
$words = Part 'Words'
$words.Text = $env:HAMRAH_TIP_TEXT
$words.FlowDirection = Direction $env:HAMRAH_TIP_TEXT_DIR
$words.Foreground = Brush $env:HAMRAH_TIP_INK
$mentor = Part 'Mentor'
$mentor.Text = $env:HAMRAH_TIP_MENTOR
$mentor.FlowDirection = Direction $env:HAMRAH_TIP_MENTOR_DIR
$mentor.HorizontalAlignment = 'Left'
$mentor.Foreground = Brush $env:HAMRAH_TIP_QUIET
# A notice: each line its own text block in its own direction, in place of the tip's words; the mark before the first.
if (-not [string]::IsNullOrEmpty($env:HAMRAH_TIP_LINES)) {
  $lines = @($env:HAMRAH_TIP_LINES -split "`n")
  $dirs = @([string]$env:HAMRAH_TIP_LINE_DIRS -split "`n")
  $words.Visibility = 'Collapsed'
  $body = Part 'Body'
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $line = New-Object System.Windows.Controls.TextBlock
    $line.TextWrapping = 'Wrap'
    $line.FontSize = 15
    $line.LineHeight = 25
    $line.Foreground = Brush $env:HAMRAH_TIP_INK
    $line.FlowDirection = Direction $(if ($i -lt $dirs.Count) { $dirs[$i] } else { '' })
    if ($i -gt 0) { $line.Margin = New-Object System.Windows.Thickness (0, 4, 0, 0) }
    if ($i -eq 0 -and -not [string]::IsNullOrEmpty($env:HAMRAH_TIP_MARK)) {
      $mark = New-Object System.Windows.Documents.Run
      $mark.Text = [string][char]0x2716 + ' '
      $mark.Foreground = Brush $env:HAMRAH_TIP_MARK
      [void]$line.Inlines.Add($mark)
    }
    $run = New-Object System.Windows.Documents.Run
    $run.Text = $lines[$i]
    [void]$line.Inlines.Add($run)
    [void]$body.Children.Add($line)
  }
}
# The one page a press may open: a loopback journal's #/accounts/ page - the server's own check (opensThisJournal), again.
$open = [string]$env:HAMRAH_TIP_OPEN
if ($open -notmatch '^http://(127\.0\.0\.1|localhost)(:\d{1,5})?/#/accounts/[\w./?=-]+$') { $open = '' }
$openWord = if ($open -eq '') { '' } else { [string]$env:HAMRAH_TIP_OPEN_WORD }
if ([string]::IsNullOrEmpty($env:HAMRAH_TIP_USEFUL) -and [string]::IsNullOrEmpty($env:HAMRAH_TIP_NOT_NOW) -and $openWord -eq '') { (Part 'Answers').Visibility = 'Collapsed' }
foreach ($pair in @(@('Open', $openWord), @('Useful', $env:HAMRAH_TIP_USEFUL), @('NotNow', $env:HAMRAH_TIP_NOT_NOW), @('Close', $env:HAMRAH_TIP_CLOSE))) {
  $button = Part $pair[0]
  if ($pair[0] -ne 'Close') { $button.Content = $pair[1] }
  if ($pair[0] -ne 'Close' -and [string]::IsNullOrEmpty($pair[1])) { $button.Visibility = 'Collapsed' }
  $button.ToolTip = $pair[1]
  [System.Windows.Automation.AutomationProperties]::SetName($button, [string]$pair[1])
  $button.Foreground = Brush $env:HAMRAH_TIP_INK
  $button.BorderBrush = Brush $env:HAMRAH_TIP_EDGE
  $button.Tag = Brush $env:HAMRAH_TIP_HOVER
}

$script:answered = $false
$script:elapsed = 0.0
$motion = [System.Windows.SystemParameters]::ClientAreaAnimation
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(250)

function Fade([double]$to, [scriptblock]$then) {
  if (-not $motion) { $window.Opacity = $to; (Part 'Shift').Y = 0; if ($then) { & $then }; return }
  $duration = New-Object System.Windows.Duration ([TimeSpan]::FromMilliseconds(200))
  $ease = New-Object System.Windows.Media.Animation.CubicEase
  $ease.EasingMode = 'EaseOut'
  $fade = New-Object System.Windows.Media.Animation.DoubleAnimation ($to, $duration)
  $fade.EasingFunction = $ease
  if ($then) { $fade.Add_Completed($then) }
  $window.BeginAnimation([System.Windows.UIElement]::OpacityProperty, $fade)
  if ($to -gt 0) {
    $rise = New-Object System.Windows.Media.Animation.DoubleAnimation (0, $duration)
    $rise.EasingFunction = $ease
    (Part 'Shift').BeginAnimation([System.Windows.Media.TranslateTransform]::YProperty, $rise)
  }
}

function Leave([string]$answer) {
  if ($script:answered) { return }
  $script:answered = $true
  $timer.Stop()
  if ($answer -ne '') { [Console]::Out.Write($answer); [Console]::Out.Flush() }
  Fade 0 { $window.Close() }
}

(Part 'Open').Add_Click({ if ($open -ne '') { try { Start-Process $open } catch { } }; Leave '' })
(Part 'Useful').Add_Click({ Leave 'USEFUL' })
(Part 'NotNow').Add_Click({ Leave 'NOT_NOW' })
(Part 'Close').Add_Click({ Leave '' })
$timer.Add_Tick({
  if (-not $window.IsMouseOver) { $script:elapsed += 0.25 }
  if ($script:elapsed -ge $seconds) { Leave '' }
})

$window.Add_SourceInitialized({
  $handle = (New-Object System.Windows.Interop.WindowInteropHelper $window).Handle
  $style = [HamrahTip.Native]::GetWindowLong($handle, -20)
  [void][HamrahTip.Native]::SetWindowLong($handle, -20, ($style -bor 0x08000080))
})
$window.Add_ContentRendered({
  $area = [System.Windows.SystemParameters]::WorkArea
  $window.Left = if ($rtl) { $area.Left + 16 } else { $area.Right - $window.ActualWidth - 16 }
  $window.Top = $area.Bottom - $window.ActualHeight - 16
  Fade 1 $null
  # The journal's chime, once, as it appears (a plan's fill); kept in a script variable so it plays to its end.
  if (-not [string]::IsNullOrEmpty($env:HAMRAH_TIP_SOUND)) {
    try { $script:chime = New-Object System.Media.SoundPlayer $env:HAMRAH_TIP_SOUND; $script:chime.Play() } catch { }
  }
  # A notice stays until x: no countdown at 0 seconds (and the server gave its child no kill timer).
  if ($seconds -gt 0) { $timer.Start() }
})
$window.Add_Closed({ [System.Windows.Threading.Dispatcher]::CurrentDispatcher.InvokeShutdown() })
$window.Show()
[System.Windows.Threading.Dispatcher]::Run()
